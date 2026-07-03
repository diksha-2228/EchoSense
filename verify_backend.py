import os
import io
import unittest
import numpy as np
import soundfile as sf
from app import app

class TestEchoSenseBackend(unittest.TestCase):
    def setUp(self):
        # Create a mock 16kHz WAV file of 2 seconds
        self.sample_rate = 16000
        self.duration = 2.0
        self.temp_filename = "mock_test_speech.wav"
        
        # Generate a mock speech wave (sum of sine waves + noise)
        t = np.linspace(0, self.duration, int(self.sample_rate * self.duration), endpoint=False)
        data = 0.4 * np.sin(2 * np.pi * 300 * t) + 0.1 * np.sin(2 * np.pi * 600 * t) + 0.05 * np.random.normal(size=t.shape)
        
        sf.write(self.temp_filename, data, self.sample_rate)
        
        # Configure Flask app for testing
        app.config['TESTING'] = True
        self.client = app.test_client()

    def tearDown(self):
        if os.path.exists(self.temp_filename):
            os.remove(self.temp_filename)

    def test_static_routes(self):
        """Test that the static index route is served correctly."""
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"EchoSense", response.data)

    def test_predict_no_file(self):
        """Test predict API handles request with no file."""
        response = self.client.post('/api/predict')
        self.assertEqual(response.status_code, 400)
        data = response.get_json()
        self.assertFalse(data['success'])
        self.assertEqual(data['error'], "No file uploaded")

    def test_predict_success(self):
        """Test predict API successfully reads WAV file and returns emotions."""
        with open(self.temp_filename, 'rb') as f:
            audio_bytes = f.read()

        response = self.client.post(
            '/api/predict',
            data={'file': (io.BytesIO(audio_bytes), 'audio.wav')},
            content_type='multipart/form-data'
        )
        
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        
        # Schema assertions
        self.assertTrue(data['success'])
        self.assertIn('dominant_emotion', data)
        self.assertIn('predictions', data)
        self.assertIn('metadata', data)
        
        # Emotion validation
        predictions = data['predictions']
        self.assertEqual(len(predictions), 4) # Happy, Sad, Angry, Neutral
        
        # Verify scores sum up to approximately 1.0 (within epsilon due to float rounding)
        total_score = sum(p['score'] for p in predictions)
        self.assertAlmostEqual(total_score, 1.0, places=3)
        
        # Check metadata
        meta = data['metadata']
        self.assertEqual(meta['original_samplerate'], self.sample_rate)
        self.assertEqual(meta['target_samplerate'], 16000)
        self.assertEqual(meta['duration_seconds'], self.duration)
        
        print("\nVerification Test Successful!")
        print(f"Dominant Emotion: {data['dominant_emotion']}")
        print("Scores:")
        for p in predictions:
            print(f"  {p['label']}: {p['score']:.4f}")

if __name__ == '__main__':
    unittest.main()
