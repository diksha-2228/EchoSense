# EchoSense - Speech Emotion Recognizer

EchoSense is a web application that recognizes emotions from speech in real time. It uses a state-of-the-art pre-trained deep learning model, **Wav2Vec2** (specifically `superb/wav2vec2-base-superb-er` fine-tuned for emotion recognition), served via a lightweight **Flask** API, and displayed on a modern, high-fidelity **glassmorphism** dashboard.

---

## Key Features

1. **Live Microphone Recording**: Speak directly into the browser. Audio is downsampled on-the-fly and encoded into a standard 16kHz mono WAV file to ensure compatibility with Wav2Vec2, eliminating the need for complex server-side audio decoders like `ffmpeg`.
2. **Real-time Waveform Canvas**: Watch your voice render as a beautiful, reactive glowing neon wave during recording using the browser's Web Audio API.
3. **Audio File Uploads**: Drag and drop WAV, MP3, and other common formats. The backend server automatically resamples them to 16kHz using `librosa`.
4. **Dominant Emotion & Confidence breakdown**: EchoSense classifies speech into four primary emotions (Happy, Angry, Neutral, Sad) and displays percentage scores on responsive progress bars.
5. **Local Storage Session History**: Replay and track your recordings across browser refreshes in an interactive logs panel.

---

## Project Structure

```
Projects/
├── app.py                  # Flask Web Server & API
├── requirements.txt        # Project package requirements
├── verify_backend.py       # Automated testing suite
├── README.md               # User guide & documentation
└── static/                 # Frontend Static Directory
    ├── index.html          # Web dashboard layout
    ├── style.css           # Premium glassmorphic styling
    └── app.js              # Recording, Canvas rendering & API fetching
```

---

## Getting Started

### 1. Install Dependencies
Dependencies are already installed on your system, but if you need to run this on another machine, run:
```bash
pip install -r requirements.txt
```

### 2. Start the Server
Run the Flask server from this directory:
```bash
python app.py
```
This will pre-load the Wav2Vec2 model on your CPU and spin up the server at:
**[http://localhost:5000](http://localhost:5000)**

### 3. Open the Application
Open your web browser and navigate to `http://localhost:5000`. 
- **Microphone access**: Grant permission to record when prompted.
- **Recording**: Click **Start Recording**, speak, click **Stop Recording**, then **Analyze Emotion**.
- **Uploading**: Drag and drop any speech audio file into the zone and click **Analyze Emotion**.

---

## Running Automated Verification Tests

To verify that the API endpoints, file uploads, resampling logic, and neural network predictions are functioning correctly, you can run the test suite:
```bash
python verify_backend.py
```
This will simulate mock WAV file uploads and verify response states, schemas, and classification totals.
