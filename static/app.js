/* ==========================================================================
   EchoSense JavaScript Logic - Recording, Downsampling, and API Integration
   ========================================================================== */

// --- Global Variables ---
let audioContext = null;
let mediaStream = null;
let scriptProcessor = null;
let audioSource = null;
let analyserNode = null;
let recordedChunks = [];
let sampleRate = 16000; // Standard samplerate for Wav2Vec2
let recordingStartTime = 0;
let timerInterval = null;
let isRecording = false;

// Audio variables
let recordedWavBlob = null;
let uploadedFile = null;
let activeTab = 'record'; // 'record' or 'upload'

// History data array
let historyData = [];

// DOM Elements
const recordBtn = document.getElementById('record-btn');
const recordIcon = document.getElementById('record-icon');
const recordText = document.getElementById('record-text');
const timerDisplay = document.getElementById('timer');
const analyzeRecordedBtn = document.getElementById('analyze-recorded-btn');
const audioPreviewContainer = document.getElementById('audio-preview-container');
const audioPlayback = document.getElementById('audio-playback');
const canvas = document.getElementById('waveform');
const canvasCtx = canvas.getContext('2d');

const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const selectedFileDetails = document.getElementById('selected-file-details');
const fileNameDisplay = document.getElementById('file-name');
const fileSizeDisplay = document.getElementById('file-size');
const removeFileBtn = document.getElementById('remove-file-btn');
const uploadPlayback = document.getElementById('upload-playback');
const analyzeUploadedBtn = document.getElementById('analyze-uploaded-btn');

const resultsPlaceholder = document.getElementById('results-placeholder');
const resultsDisplay = document.getElementById('results-display');
const dominantEmotionText = document.getElementById('dominant-emotion-text');
const emotionEmoji = document.getElementById('emotion-emoji');
const emotionDescription = document.getElementById('emotion-description');
const resetResultsBtn = document.getElementById('reset-results-btn');

// Progress bars and values
const progressHappy = document.getElementById('progress-happy');
const valHappy = document.getElementById('val-happy');
const progressAngry = document.getElementById('progress-angry');
const valAngry = document.getElementById('val-angry');
const progressNeutral = document.getElementById('progress-neutral');
const valNeutral = document.getElementById('val-neutral');
const progressSad = document.getElementById('progress-sad');
const valSad = document.getElementById('val-sad');

// Metadata
const metaSr = document.getElementById('meta-sr');
const metaDuration = document.getElementById('meta-duration');

// History Table
const historyTbody = document.getElementById('history-tbody');
const clearHistoryBtn = document.getElementById('clear-history-btn');

// Status Badge
const statusBadge = document.getElementById('status-badge');
const statusText = document.getElementById('status-text');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    // Check connection/status on load
    checkBackendHealth();
    
    // Initialize canvas drawing (shows a static horizontal line on load)
    drawWaveformStatic();
    
    // Load history from localStorage
    loadHistory();
    
    // Set up Event Listeners
    setupEventListeners();
});

// --- Tab Switching ---
window.switchTab = function(tab) {
    activeTab = tab;
    
    // Reset any state of the other tab
    if (tab === 'record') {
        document.getElementById('tab-record').classList.add('active');
        document.getElementById('tab-upload').classList.remove('active');
        document.getElementById('panel-record').classList.add('active');
        document.getElementById('panel-upload').classList.remove('active');
    } else {
        document.getElementById('tab-record').classList.remove('active');
        document.getElementById('tab-upload').classList.add('active');
        document.getElementById('panel-record').classList.remove('active');
        document.getElementById('panel-upload').classList.add('active');
    }
};

// Check if Flask backend is available
async function checkBackendHealth() {
    try {
        statusBadge.className = 'status-badge connecting';
        statusText.textContent = 'Loading Model...';
        
        // Quick fetch to verify backend response
        const res = await fetch('/');
        if (res.ok) {
            statusBadge.className = 'status-badge connected';
            statusText.textContent = 'Model Ready';
        } else {
            throw new Error();
        }
    } catch (e) {
        statusBadge.className = 'status-badge error';
        statusText.textContent = 'Server Offline';
    }
}

// --- Event Listeners ---
function setupEventListeners() {
    // Microphone Recording
    recordBtn.addEventListener('click', toggleRecording);
    analyzeRecordedBtn.addEventListener('click', () => analyzeAudio(recordedWavBlob, 'Mic Recording'));
    
    // File Upload Drag & Drop
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            handleSelectedFile(e.dataTransfer.files[0]);
        }
    });
    
    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleSelectedFile(e.target.files[0]);
        }
    });
    
    removeFileBtn.addEventListener('click', removeUploadedFile);
    analyzeUploadedBtn.addEventListener('click', () => analyzeAudio(uploadedFile, 'Uploaded File'));
    
    // Results reset
    resetResultsBtn.addEventListener('click', resetResults);
    
    // History
    clearHistoryBtn.addEventListener('click', clearHistory);
}

// --- Recording Functions ---
async function toggleRecording() {
    if (isRecording) {
        stopRecording();
    } else {
        await startRecording();
    }
}

async function startRecording() {
    recordedChunks = [];
    recordedWavBlob = null;
    audioPreviewContainer.classList.add('hidden');
    analyzeRecordedBtn.disabled = true;
    
    try {
        // Request microphone permission
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        
        // Setup AudioContext with exact sampling rate for model compatibility
        audioContext = new (window.AudioContext || window.webkitAudioContext)({
            sampleRate: sampleRate
        });
        
        // Create audio nodes
        audioSource = audioContext.createMediaStreamSource(mediaStream);
        analyserNode = audioContext.createAnalyser();
        analyserNode.fftSize = 2048;
        
        // ScriptProcessorNode downsamples and buffers inputs
        const bufferSize = 4096;
        scriptProcessor = audioContext.createScriptProcessor(bufferSize, 1, 1);
        
        // Link nodes
        audioSource.connect(analyserNode);
        analyserNode.connect(scriptProcessor);
        scriptProcessor.connect(audioContext.destination);
        
        // Process audio stream buffer chunks
        scriptProcessor.onaudioprocess = (e) => {
            const inputBuffer = e.inputBuffer.getChannelData(0);
            // Must clone the array buffer since it gets recycled by browser
            recordedChunks.push(new Float32Array(inputBuffer));
        };
        
        // UI updates
        isRecording = true;
        recordBtn.classList.add('recording');
        recordIcon.className = 'fa-solid fa-square';
        recordText.textContent = 'Stop Recording';
        
        // Timer initiation
        recordingStartTime = Date.now();
        timerDisplay.textContent = '00:00';
        timerInterval = setInterval(updateTimer, 1000);
        
        // Waveform canvas rendering loop
        drawWaveformActive();
        
    } catch (err) {
        console.error('Error accessing microphone: ', err);
        alert('Could not access microphone. Please check browser permissions.');
    }
}

function stopRecording() {
    if (!isRecording) return;
    
    // Stop recording processes
    isRecording = false;
    clearInterval(timerInterval);
    
    // Stop tracks on the media stream (turns off mic light)
    if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
    }
    
    // Disconnect Web Audio nodes
    if (scriptProcessor) scriptProcessor.disconnect();
    if (audioSource) audioSource.disconnect();
    
    // Reset UI
    recordBtn.classList.remove('recording');
    recordIcon.className = 'fa-solid fa-circle';
    recordText.textContent = 'Start Recording';
    
    // Merge PCM Float32 sub-arrays into a single array
    const mergedPCM = mergePCMChunks(recordedChunks);
    
    // Encode to standard WAV
    recordedWavBlob = encodeWAV(mergedPCM, sampleRate);
    
    // Setup Audio Player Playback
    const audioURL = URL.createObjectURL(recordedWavBlob);
    audioPlayback.src = audioURL;
    audioPreviewContainer.classList.remove('hidden');
    
    // Enable analyze button
    analyzeRecordedBtn.disabled = false;
    
    // Draw horizontal line on canvas
    drawWaveformStatic();
}

function updateTimer() {
    const elapsed = Math.floor((Date.now() - recordingStartTime) / 1000);
    const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const secs = String(elapsed % 60).padStart(2, '0');
    timerDisplay.textContent = `${mins}:${secs}`;
}

// Merge separate float array buffers into one sequential float array
function mergePCMChunks(chunks) {
    let totalLength = 0;
    for (let i = 0; i < chunks.length; i++) {
        totalLength += chunks[i].length;
    }
    
    const result = new Float32Array(totalLength);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
        result.set(chunks[i], offset);
        offset += chunks[i].length;
    }
    return result;
}

// --- WAV Encoder ---
function encodeWAV(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    
    // Helpers to write ASCII codes
    const writeString = (view, offset, string) => {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    };
    
    /* RIFF identifier */
    writeString(view, 0, 'RIFF');
    /* file length */
    view.setUint32(4, 36 + samples.length * 2, true);
    /* RIFF type */
    writeString(view, 8, 'WAVE');
    /* format chunk identifier */
    writeString(view, 12, 'fmt ');
    /* format chunk length */
    view.setUint32(16, 16, true);
    /* sample format (raw PCM) */
    view.setUint16(20, 1, true);
    /* channel count (mono) */
    view.setUint16(22, 1, true);
    /* sample rate */
    view.setUint32(24, sampleRate, true);
    /* byte rate (sample rate * block align) */
    view.setUint32(28, sampleRate * 2, true);
    /* block align (channel count * bytes per sample) */
    view.setUint16(32, 2, true);
    /* bits per sample (16-bit PCM) */
    view.setUint16(34, 16, true);
    /* data chunk identifier */
    writeString(view, 36, 'data');
    /* data chunk length */
    view.setUint32(40, samples.length * 2, true);
    
    // float to 16bit PCM conversion
    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
        let s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    
    return new Blob([view], { type: 'audio/wav' });
}

// --- Waveform Canvas Visualization ---
function drawWaveformStatic() {
    const width = canvas.width;
    const height = canvas.height;
    
    canvasCtx.fillStyle = 'rgba(8, 11, 24, 0.2)';
    canvasCtx.fillRect(0, 0, width, height);
    
    canvasCtx.lineWidth = 2;
    canvasCtx.strokeStyle = 'rgba(139, 92, 246, 0.3)';
    canvasCtx.beginPath();
    canvasCtx.moveTo(0, height / 2);
    canvasCtx.lineTo(width, height / 2);
    canvasCtx.stroke();
}

function drawWaveformActive() {
    if (!isRecording) return;
    
    requestAnimationFrame(drawWaveformActive);
    
    const bufferLength = analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyserNode.getByteTimeDomainData(dataArray);
    
    const width = canvas.width;
    const height = canvas.height;
    
    canvasCtx.fillStyle = '#080b18';
    canvasCtx.fillRect(0, 0, width, height);
    
    // Create a beautiful glowing gradient for the wave line
    const gradient = canvasCtx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#06b6d4'); // Cyan
    gradient.addColorStop(0.5, '#8b5cf6'); // Violet
    gradient.addColorStop(1, '#f43f5e'); // Rose
    
    canvasCtx.lineWidth = 3;
    canvasCtx.strokeStyle = gradient;
    canvasCtx.shadowBlur = 10;
    canvasCtx.shadowColor = 'rgba(139, 92, 246, 0.5)';
    canvasCtx.beginPath();
    
    const sliceWidth = width * 1.0 / bufferLength;
    let x = 0;
    
    for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0; // Normalized byte values
        const y = v * height / 2;
        
        if (i === 0) {
            canvasCtx.moveTo(x, y);
        } else {
            canvasCtx.lineTo(x, y);
        }
        
        x += sliceWidth;
    }
    
    canvasCtx.lineTo(canvas.width, canvas.height / 2);
    canvasCtx.stroke();
    canvasCtx.shadowBlur = 0; // reset shadow for next paints
}

// --- Upload functions ---
function handleSelectedFile(file) {
    if (!file.type.startsWith('audio/')) {
        alert('Please drop an audio file!');
        return;
    }
    
    uploadedFile = file;
    fileNameDisplay.textContent = file.name;
    
    // Format File Size
    const sizeInMB = (file.size / (1024 * 1024)).toFixed(2);
    fileSizeDisplay.textContent = `${sizeInMB} MB`;
    
    // Set Playback Source
    const fileURL = URL.createObjectURL(file);
    uploadPlayback.src = fileURL;
    
    // Toggle displays
    dropZone.classList.add('hidden');
    selectedFileDetails.classList.remove('hidden');
}

function removeUploadedFile() {
    uploadedFile = null;
    uploadPlayback.src = '';
    fileInput.value = '';
    dropZone.classList.remove('hidden');
    selectedFileDetails.classList.add('hidden');
}

// --- API Processing & Emotion Mapping ---
async function analyzeAudio(audioBlobOrFile, sourceName) {
    if (!audioBlobOrFile) return;
    
    // Show spinner and toggle analyze buttons loading state
    setLoadingState(true);
    
    const formData = new FormData();
    formData.append('file', audioBlobOrFile, 'audio.wav');
    
    try {
        const response = await fetch('/api/predict', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (data.success) {
            renderResults(data);
            saveToHistory(sourceName, data);
        } else {
            alert(`Analysis failed: ${data.error}`);
        }
        
    } catch (e) {
        console.error('Error contacting predict API: ', e);
        alert('Server API error. Make sure Python Flask server is running.');
    } finally {
        setLoadingState(false);
    }
}

function setLoadingState(isLoading) {
    const activeBtn = activeTab === 'record' ? analyzeRecordedBtn : analyzeUploadedBtn;
    
    if (isLoading) {
        activeBtn.disabled = true;
        activeBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Analyzing...';
        recordBtn.disabled = true;
    } else {
        activeBtn.disabled = false;
        activeBtn.innerHTML = '<i class="fa-solid fa-brain"></i> Analyze Emotion';
        recordBtn.disabled = false;
    }
}

// Map Dominant Emotion name to description and emoji
const EMOTION_TEMPLATES = {
    'Happy': {
        emoji: '😄',
        desc: 'Your voice exhibits high energy and brightness. This signals enthusiasm, happiness, or positive engagement.'
    },
    'Angry': {
        emoji: '😡',
        desc: 'Your voice shows strong force and high pitch variation. This indicates anger, intense frustration, or urgency.'
    },
    'Neutral': {
        emoji: '😐',
        desc: 'Your voice is steady and level. This suggests a calm, objective, or composed emotional state.'
    },
    'Sad': {
        emoji: '😢',
        desc: 'Your voice has a lower pitch and slower pace, suggesting sadness, exhaustion, or a quiet state.'
    }
};

function renderResults(data) {
    // Hide placeholder, show card
    resultsPlaceholder.classList.add('hidden');
    resultsDisplay.classList.remove('hidden');
    
    const dominant = data.dominant_emotion;
    const template = EMOTION_TEMPLATES[dominant] || { emoji: '👤', desc: 'Emotion detected.' };
    
    // Set dominant text and emoji
    dominantEmotionText.textContent = dominant;
    emotionEmoji.textContent = template.emoji;
    emotionDescription.textContent = template.desc;
    
    // Update individual bar heights and labels
    // Reset all bars to 0 first to trigger CSS transitions
    const resetBar = (bar, label) => {
        bar.style.width = '0%';
        label.textContent = '0%';
    };
    resetBar(progressHappy, valHappy);
    resetBar(progressAngry, valAngry);
    resetBar(progressNeutral, valNeutral);
    resetBar(progressSad, valSad);
    
    // Animate to new values
    setTimeout(() => {
        data.predictions.forEach(p => {
            const pct = Math.round(p.score * 100);
            if (p.label === 'Happy') {
                progressHappy.style.width = `${pct}%`;
                valHappy.textContent = `${pct}%`;
            } else if (p.label === 'Angry') {
                progressAngry.style.width = `${pct}%`;
                valAngry.textContent = `${pct}%`;
            } else if (p.label === 'Neutral') {
                progressNeutral.style.width = `${pct}%`;
                valNeutral.textContent = `${pct}%`;
            } else if (p.label === 'Sad') {
                progressSad.style.width = `${pct}%`;
                valSad.textContent = `${pct}%`;
            }
        });
    }, 100);
    
    // Set metadata values
    metaSr.textContent = `${data.metadata.original_samplerate} Hz`;
    metaDuration.textContent = `${data.metadata.duration_seconds}s`;
}

function resetResults() {
    resultsPlaceholder.classList.remove('hidden');
    resultsDisplay.classList.add('hidden');
}

// --- History Tracker ---
function saveToHistory(sourceName, data) {
    const dominant = data.dominant_emotion;
    const confidence = data.predictions.find(p => p.label === dominant);
    const confidencePercent = confidence ? Math.round(confidence.score * 100) : 0;
    
    const item = {
        id: Date.now(),
        timestamp: new Date().toLocaleString(),
        source: sourceName,
        duration: `${data.metadata.duration_seconds}s`,
        emotion: dominant,
        confidence: `${confidencePercent}%`
    };
    
    // Add to the front of history array
    historyData.unshift(item);
    
    // Keep max 10 records
    if (historyData.length > 10) {
        historyData.pop();
    }
    
    // Write back to storage
    localStorage.setItem('echosense_history', JSON.stringify(historyData));
    
    // Update DOM
    renderHistoryTable();
}

function loadHistory() {
    const raw = localStorage.getItem('echosense_history');
    if (raw) {
        historyData = JSON.parse(raw);
        renderHistoryTable();
    }
}

function renderHistoryTable() {
    if (historyData.length === 0) {
        historyTbody.innerHTML = `
            <tr class="empty-history-row">
                <td colspan="6">No previous analysis found. Analyze some audio to start your logs!</td>
            </tr>
        `;
        return;
    }
    
    historyTbody.innerHTML = '';
    
    historyData.forEach((item) => {
        const tr = document.createElement('tr');
        const emotionClass = item.emotion.toLowerCase();
        
        tr.innerHTML = `
            <td>${item.timestamp}</td>
            <td>${item.source}</td>
            <td>${item.duration}</td>
            <td><span class="history-emotion-badge ${emotionClass}">${item.emotion}</span></td>
            <td><strong>${item.confidence}</strong></td>
            <td>
                <button class="history-action-btn" onclick="deleteHistoryItem(${item.id})" title="Delete record">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </td>
        `;
        
        historyTbody.appendChild(tr);
    });
}

window.deleteHistoryItem = function(id) {
    historyData = historyData.filter(item => item.id !== id);
    localStorage.setItem('echosense_history', JSON.stringify(historyData));
    renderHistoryTable();
};

function clearHistory() {
    if (confirm('Are you sure you want to clear your analysis logs?')) {
        historyData = [];
        localStorage.removeItem('echosense_history');
        renderHistoryTable();
    }
}
