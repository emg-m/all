from flask import Flask, render_template, request, jsonify
import subprocess
import os
import signal
import random # Added for shuffle functionality

# Determine the root path of the application
APP_ROOT = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__,
            root_path=APP_ROOT,
            static_folder=os.path.join(APP_ROOT, 'static'),
            template_folder=os.path.join(APP_ROOT, 'templates'))

# --- Configuration & Global Variables ---
MUSIC_LIBRARY_PATH = "/tmp/my_music_library"  # Default library path for testing
SUPPORTED_EXTENSIONS = {'.mp3', '.wav', '.ogg', '.flac'}

music_library = []  # List of discovered audio file paths

current_process = None
current_song_path = None # Path of the song being actively played or paused by mpg123
is_paused = False

song_queue = []
current_queue_index = -1 # Index in song_queue that is currently playing or selected

# Dummy MP3 paths for testing (can be removed if library scan is primary source)
TEST_MP3_PATH = "/tmp/test.mp3"
TEST_MP3_PATH_2 = "/tmp/test2.mp3"

# --- Music Library Scanning ---
def scan_music_library():
    global music_library
    music_library.clear()
    print(f"Scanning music library at: {MUSIC_LIBRARY_PATH}")
    for root, _, files in os.walk(MUSIC_LIBRARY_PATH):
        for file in files:
            file_path = os.path.join(root, file)
            _, ext = os.path.splitext(file)
            if ext.lower() in SUPPORTED_EXTENSIONS:
                music_library.append(os.path.abspath(file_path))
    music_library.sort()
    print(f"Found {len(music_library)} songs.")

# --- Internal Player Functions ---
def _stop_current_playback():
    global current_process, is_paused # current_song_path is intentionally not reset here
    if current_process:
        try:
            if current_process.poll() is None:
                current_process.terminate()
                current_process.wait(timeout=1) # Shortened timeout
        except subprocess.TimeoutExpired:
            if current_process.poll() is None:
                current_process.kill()
        except Exception as e:
            print(f"Error stopping playback: {e}")
        current_process = None
    is_paused = False

def _play_song_from_queue(index):
    global current_process, current_song_path, is_paused, current_queue_index, song_queue
    _stop_current_playback()

    if 0 <= index < len(song_queue):
        song_to_play = song_queue[index]
        if not os.path.exists(song_to_play):
            print(f"Error: Song {song_to_play} not found.")
            current_song_path = song_to_play
            current_queue_index = index
            return False

        try:
            current_process = subprocess.Popen(['mpg123', '-q', song_to_play])
            current_song_path = song_to_play
            current_queue_index = index
            is_paused = False
            print(f"Playing song: {current_song_path} at index {current_queue_index}")
            return True
        except Exception as e:
            print(f"Error starting playback for {song_to_play}: {str(e)}")
            current_song_path = song_to_play
            current_queue_index = index
            return False
    else:
        # current_song_path = None # Keep current_song_path as is, _stop_current_playback doesn't clear it
        print(f"Index {index} out of bounds for queue.")
        return False

# --- Flask Routes ---
@app.route('/')
def index():
    return render_template('index.html')

# Player Controls
@app.route('/play', methods=['POST'])
def play():
    global song_queue, current_queue_index, is_paused, current_process, current_song_path
    data = request.get_json(silent=True)
    requested_file_path = data.get('file_path') if data else None

    if requested_file_path:
        if not os.path.exists(requested_file_path):
            return jsonify(status='error', message=f'File not found: {requested_file_path}'), 400

        _stop_current_playback()
        song_queue.clear()
        song_queue.append(requested_file_path)
        current_queue_index = 0
        if _play_song_from_queue(0):
            return jsonify(status='success', message=f'Playing: {os.path.basename(current_song_path)}', queue=song_queue, currentIndex=current_queue_index)
        else:
            return jsonify(status='error', message=f'Failed to play {os.path.basename(requested_file_path)}', queue=song_queue, currentIndex=current_queue_index), 500

    if is_paused and current_process and current_process.poll() is None:
        try:
            current_process.send_signal(signal.SIGCONT)
            is_paused = False
            return jsonify(status='success', message='Playback resumed')
        except Exception as e:
            return jsonify(status='error', message=f'Error resuming: {str(e)}'), 500

    if not song_queue:
        if not music_library:
            scan_music_library()
        if music_library:
            song_queue.extend(music_library)
            current_queue_index = 0 # Start from the beginning of the newly populated queue
        else:
            return jsonify(status='error', message='Queue and music library are empty.'), 400

    if current_queue_index < 0 or current_queue_index >= len(song_queue):
        if song_queue : # If queue has items, but index is invalid, play first
             current_queue_index = 0
        else: # If queue is actually empty (e.g. library was also empty)
             return jsonify(status='error', message='Queue is empty, nothing to play.'), 400


    if _play_song_from_queue(current_queue_index):
        return jsonify(status='success', message=f'Playing from queue: {os.path.basename(current_song_path)}', queue=song_queue, currentIndex=current_queue_index)
    else:
        return jsonify(status='error', message='Failed to play from queue', current_song=os.path.basename(current_song_path) if current_song_path else "N/A", queue=song_queue, currentIndex=current_queue_index), 500

@app.route('/pause', methods=['POST'])
def pause():
    global current_process, is_paused
    if current_process and not is_paused and current_process.poll() is None:
        try:
            current_process.send_signal(signal.SIGSTOP)
            is_paused = True
            return jsonify(status='success', message='Playback paused')
        except Exception as e:
            return jsonify(status='error', message=f'Error pausing: {str(e)}'), 500
    elif is_paused:
        return jsonify(status='info', message='Playback is already paused')
    else:
        return jsonify(status='error', message='Player not running or no song playing'), 400

@app.route('/resume', methods=['POST'])
def resume():
    global current_process, is_paused
    if current_process and is_paused and current_process.poll() is None :
        try:
            current_process.send_signal(signal.SIGCONT)
            is_paused = False
            return jsonify(status='success', message='Playback resumed')
        except Exception as e:
            return jsonify(status='error', message=f'Error resuming: {str(e)}'), 500
    elif not is_paused and current_process and current_process.poll() is None:
         return jsonify(status='info', message='Playback is already playing')
    else:
        return jsonify(status='error', message='No song is paused or player not running'), 400

@app.route('/stop', methods=['POST'])
def stop():
    _stop_current_playback()
    return jsonify(status='success', message='Playback stopped')

@app.route('/next', methods=['POST'])
def next_track():
    global current_queue_index, song_queue, current_song_path
    if not song_queue:
        return jsonify(status='error', message="Queue is empty"), 400
    new_index = current_queue_index + 1
    if _play_song_from_queue(new_index):
        return jsonify(status='success', message=f'Playing next: {os.path.basename(current_song_path)}', queue=song_queue, currentIndex=current_queue_index)
    else:
        _stop_current_playback()
        current_song_path = None # Clear song path at end of queue
        current_queue_index = len(song_queue)
        return jsonify(status='info', message="End of queue or error playing next", queue=song_queue, currentIndex=current_queue_index)

@app.route('/prev', methods=['POST'])
def prev_track():
    global current_queue_index, song_queue
    if not song_queue:
        return jsonify(status='error', message="Queue is empty"), 400
    new_index = current_queue_index - 1
    if _play_song_from_queue(new_index):
        return jsonify(status='success', message=f'Playing previous: {os.path.basename(current_song_path)}', queue=song_queue, currentIndex=current_queue_index)
    else:
        current_queue_index = -1
        return jsonify(status='info', message="Start of queue or error playing previous", queue=song_queue, currentIndex=current_queue_index)

# Queue Management Routes
@app.route('/queue/add', methods=['POST'])
def add_to_queue():
    global song_queue
    data = request.get_json()
    if not data: return jsonify(status='error', message='Invalid request body'), 400
    added_paths = []
    paths_to_add = []
    if 'file_path' in data: paths_to_add.append(data['file_path'])
    elif 'file_paths' in data: paths_to_add.extend(data['file_paths'])
    else: return jsonify(status='error', message='Missing file_path or file_paths'), 400

    for p in paths_to_add:
        if isinstance(p, str) and os.path.exists(p):
            song_queue.append(p)
            added_paths.append(p)
        else:
            return jsonify(status='error', message=f'Invalid or non-existent path: {p}', added=added_paths), 400
    return jsonify(status='success', message=f'Added {len(added_paths)} song(s)', queue=song_queue, currentIndex=current_queue_index)

@app.route('/queue/remove', methods=['POST'])
def remove_from_queue():
    global song_queue, current_queue_index, current_song_path
    data = request.get_json()
    if not data or 'index' not in data: return jsonify(status='error', message='Missing index'), 400
    try: idx_to_remove = int(data['index'])
    except ValueError: return jsonify(status='error', message='Index must be an integer'), 400

    if 0 <= idx_to_remove < len(song_queue):
        removed_song_path = song_queue.pop(idx_to_remove)
        if idx_to_remove == current_queue_index:
            _stop_current_playback()
            current_song_path = None
            if current_queue_index >= len(song_queue) and len(song_queue) > 0 :
                 current_queue_index = len(song_queue) -1
            elif not song_queue:
                 current_queue_index = -1
        elif idx_to_remove < current_queue_index:
            current_queue_index -= 1
        return jsonify(status='success', message=f'Removed {os.path.basename(removed_song_path)}', queue=song_queue, currentIndex=current_queue_index)
    else:
        return jsonify(status='error', message='Index out of bounds'), 400

@app.route('/queue/clear', methods=['POST'])
def clear_queue():
    global song_queue, current_queue_index, current_song_path
    _stop_current_playback()
    song_queue.clear()
    current_song_path = None
    current_queue_index = -1
    return jsonify(status='success', message='Queue cleared', queue=song_queue, currentIndex=current_queue_index)

@app.route('/queue/shuffle', methods=['POST'])
def shuffle_queue():
    global song_queue, current_queue_index, current_song_path
    if not song_queue:
        return jsonify(status='info', message="Queue is empty, nothing to shuffle."), 400

    _stop_current_playback()
    random.shuffle(song_queue)
    current_song_path = None # No song is actively playing after shuffle
    current_queue_index = -1   # Reset index, user needs to press play
    return jsonify(status='success', message='Queue shuffled.', queue=song_queue, currentIndex=current_queue_index)

@app.route('/queue/load_library_shuffled', methods=['POST'])
def load_library_shuffled():
    global song_queue, current_queue_index, current_song_path, music_library
    if not music_library:
        # Optionally scan if library is empty, or rely on prior scan
        scan_music_library()
        if not music_library: # Still empty after scan
             return jsonify(status='error', message="Music library is empty."), 400

    _stop_current_playback()
    song_queue = list(music_library) # Make a copy
    random.shuffle(song_queue)
    current_song_path = None
    current_queue_index = -1
    return jsonify(status='success', message='Library loaded into queue and shuffled.', queue=song_queue, currentIndex=current_queue_index)

@app.route('/queue', methods=['GET'])
def get_queue():
    return jsonify(queue=song_queue, currentIndex=current_queue_index, currentSong=os.path.basename(current_song_path) if current_song_path else "N/A")

# Library Routes
@app.route('/library/scan', methods=['GET'])
def route_scan_music_library():
    scan_music_library()
    return jsonify(status='success', message=f'Library scan complete. Found {len(music_library)} songs.', library_size=len(music_library))

@app.route('/library', methods=['GET'])
def get_music_library():
    return jsonify(library=music_library)

# Status Route
@app.route('/status', methods=['GET'])
def status():
    global current_process, current_song_path, is_paused, song_queue, current_queue_index
    player_state = "stopped"
    song_name = os.path.basename(current_song_path) if current_song_path else "N/A"

    if current_process:
        process_poll = current_process.poll()
        if process_poll is None:
            player_state = "paused" if is_paused else "playing"
        else:
            print(f"mpg123 process ended (code {process_poll}) for: {current_song_path}")
            current_process = None; is_paused = False; player_state = "stopped"
    elif current_song_path and not os.path.exists(current_song_path):
        player_state = "error"
        song_name = f"ERROR: File Missing - {os.path.basename(current_song_path)}"

    return jsonify(
        status=player_state,
        current_song=song_name,
        is_paused=is_paused,
        raw_song_path=current_song_path,
        queue=song_queue,
        currentIndex=current_queue_index,
        library_size=len(music_library)
    )

# --- Initial Scan at Startup ---
scan_music_library()

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
