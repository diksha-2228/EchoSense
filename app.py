import os
import io
import numpy as np
import soundfile as sf
import librosa
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from transformers import pipeline

app = Flask(__name__, static_folder='static', static_url_path='')
CORS(app)

# Global model variable for lazy loading
classifier = None

def get_classifier():
    global classifier
    if classifier is None:
        print("Loading Speech Emotion Recognition model (superb/wav2vec2-base-superb-er)...")
        # Load using PyTorch ('pt') explicitly to avoid TF/Keras 3 issues.
        classifier = pipeline("audio-classification", model="superb/wav2vec2-base-superb-er", framework="pt")
        print("Model loaded successfully!")
    return classifier

# Map short codes returned by superb-er model to friendly names
EMOTION_MAP = {
    "hap": "Happy",
    "ang": "Angry",
    "neu": "Neutral",
    "sad": "Sad"
}

@app.route('/')
def index():
    """Serve the index.html page."""
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/api/predict', methods=['POST'])
def predict():
    """Receive audio file, perform preprocessing/resampling, and run SER model."""
    if 'file' not in request.files:
        return jsonify({"success": False, "error": "No file uploaded"}), 400
        
    file = request.files['file']
    if file.filename == '':
        return jsonify({"success": False, "error": "Empty filename"}), 400

    try:
        # Read the uploaded audio file into memory using soundfile
        # This works for WAV directly. For other files, we read the bytes.
        file_bytes = file.read()
        audio_file = io.BytesIO(file_bytes)
        
        # soundfile.read returns a tuple of (data, samplerate)
        audio_data, samplerate = sf.read(audio_file)
        
        # If the audio has multiple channels (stereo), average them to get mono
        if len(audio_data.shape) > 1:
            audio_data = audio_data.mean(axis=1)
            
        # Wav2Vec2 models are trained on 16kHz audio. Resample if necessary.
        target_samplerate = 16000
        if samplerate != target_samplerate:
            print(f"Resampling audio from {samplerate}Hz to {target_samplerate}Hz...")
            audio_data = librosa.resample(audio_data, orig_sr=samplerate, target_sr=target_samplerate)
            
        # Get the emotion classifier
        model_pipeline = get_classifier()
        
        # Run prediction
        raw_predictions = model_pipeline({"raw": audio_data, "sampling_rate": target_samplerate})
        
        # Map predictions to user-friendly formats
        predictions = []
        for pred in raw_predictions:
            label = pred['label']
            friendly_label = EMOTION_MAP.get(label, label.capitalize())
            predictions.append({
                "label": friendly_label,
                "score": float(pred['score'])
            })
            
        # Sort predictions by score descending
        predictions.sort(key=lambda x: x['score'], reverse=True)
        dominant_emotion = predictions[0]['label']
        
        return jsonify({
            "success": True,
            "dominant_emotion": dominant_emotion,
            "predictions": predictions,
            "metadata": {
                "original_samplerate": samplerate,
                "target_samplerate": target_samplerate,
                "duration_seconds": round(len(audio_data) / target_samplerate, 2)
            }
        })
        
    except Exception as e:
        print(f"Prediction error: {e}")
        return jsonify({"success": False, "error": str(e)}), 500

if __name__ == '__main__':
    # Trigger model loading on startup so first request isn't slow
    try:
        get_classifier()
    except Exception as e:
        print(f"Error pre-loading model: {e}")
        
    print("Starting Speech Emotion Recognition server on http://localhost:5000...")
    app.run(host='0.0.0.0', port=5000, debug=True)
