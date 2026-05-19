const EXPERIMENTAL_MATCHES = [
  { frequencyHz: 245, uncertaintyHz: 50, patternIndex: 21 },
  { frequencyHz: 453, uncertaintyHz: 50, patternIndex: 17 },
  { frequencyHz: 565, uncertaintyHz: 75, patternIndex: 33 },
  { frequencyHz: 647, uncertaintyHz: 75, patternIndex: 22 },
  { frequencyHz: 934, uncertaintyHz: 100, patternIndex: 62 },
  { frequencyHz: 2160, uncertaintyHz: 500, patternIndex: 52 },
  { frequencyHz: 3163, uncertaintyHz: 800, patternIndex: 233 },
];

const J0_DERIVATIVE_ZEROS = [
  0,
  3.831706,
  7.015587,
  10.173468,
  13.323692,
  16.47063,
  19.615859,
  22.760084,
  25.903672,
  29.046829,
  32.18968,
];

const state = {
  lastPattern: null,
  lastSegments: [],
  lastAnalysis: [],
  lastSpectrum: null,
};

const els = {
  frequency: document.querySelector("#frequencyInput"),
  plate: document.querySelector("#plateSelect"),
  model: document.querySelector("#modelSelect"),
  variant: document.querySelector("#variantInput"),
  generate: document.querySelector("#generateButton"),
  download: document.querySelector("#downloadButton"),
  audio: document.querySelector("#audioInput"),
  analyze: document.querySelector("#analyzeButton"),
  top: document.querySelector("#topInput"),
  minFreq: document.querySelector("#minFreqInput"),
  maxFreq: document.querySelector("#maxFreqInput"),
  startTime: document.querySelector("#startTimeInput"),
  endTime: document.querySelector("#endTimeInput"),
  status: document.querySelector("#audioStatus"),
  table: document.querySelector("#frequencyTable"),
  patternCanvas: document.querySelector("#patternCanvas"),
  spectrumCanvas: document.querySelector("#spectrumCanvas"),
  currentFrequency: document.querySelector("#currentFrequency"),
  currentNote: document.querySelector("#currentNote"),
  modelBadge: document.querySelector("#modelBadge"),
  sumValue: document.querySelector("#sumValue"),
  modesValue: document.querySelector("#modesValue"),
  signsValue: document.querySelector("#signsValue"),
};

function basis(value, mode) {
  return mode % 2 === 0
    ? Math.cos((mode * Math.PI * value) / 2)
    : Math.sin((mode * Math.PI * value) / 2);
}

function squareField(x, y, pattern) {
  let value = 0;
  for (let i = 0; i < pattern.pairs.length; i += 1) {
    const [n, m] = pattern.pairs[i];
    value += pattern.signs[i] * basis(x, n) * basis(y, m);
  }
  return value;
}

function circularField(x, y, pattern) {
  const r = Math.hypot(x, y);
  if (r > 1) return Number.NaN;
  const theta = Math.atan2(y, x);
  const angular = pattern.n === 0
    ? 1
    : pattern.variant % 2 === 0
      ? Math.cos(pattern.n * theta)
      : Math.sin(pattern.n * theta);
  return besselJ(pattern.n, pattern.zero * r) * angular;
}

function besselJ(n, x) {
  if (Math.abs(x) < 1e-8) return n === 0 ? 1 : 0;
  if (x > 18) {
    return Math.sqrt(2 / (Math.PI * x)) * Math.cos(x - (n * Math.PI) / 2 - Math.PI / 4);
  }

  let sum = 0;
  for (let k = 0; k < 34; k += 1) {
    const sign = k % 2 === 0 ? 1 : -1;
    const numerator = Math.pow(x / 2, 2 * k + n);
    const denominator = factorial(k) * factorial(k + n);
    const term = sign * numerator / denominator;
    sum += term;
    if (Math.abs(term) < 1e-10) break;
  }
  return sum;
}

const factorialCache = [1];
function factorial(n) {
  if (factorialCache[n] !== undefined) return factorialCache[n];
  let value = factorialCache[factorialCache.length - 1];
  for (let i = factorialCache.length; i <= n; i += 1) {
    value *= i;
    factorialCache[i] = value;
  }
  return value;
}

function findPairs(sumOfSquares) {
  const pairs = [];
  const root = Math.floor(Math.sqrt(sumOfSquares));
  for (let n = 0; n <= root; n += 1) {
    for (let m = 0; m <= root; m += 1) {
      if (n * n + m * m === sumOfSquares) pairs.push([n, m]);
    }
  }
  return pairs;
}

function signCombinations(count) {
  if (count <= 0) return [];
  const combos = [];
  const total = 2 ** (count - 1);
  for (let mask = 0; mask < total; mask += 1) {
    const combo = [1];
    for (let i = 0; i < count - 1; i += 1) {
      const bit = (mask >> (count - 2 - i)) & 1;
      combo.push(bit ? -1 : 1);
    }
    combos.push(combo);
  }
  return combos;
}

function variantsForSum(sumOfSquares) {
  const pairs = findPairs(sumOfSquares);
  const variants = [];
  for (const signs of signCombinations(pairs.length)) {
    variants.push({ sumOfSquares, pairs, signs });
  }
  const nonZeroPairs = pairs.slice(1, -1);
  if (nonZeroPairs.length > 0) {
    for (const signs of signCombinations(nonZeroPairs.length)) {
      variants.push({ sumOfSquares, pairs: nonZeroPairs, signs });
    }
  }
  return variants;
}

function patternByCatalogIndex(patternIndex) {
  let found = 0;
  for (let sumOfSquares = 0; ; sumOfSquares += 1) {
    for (const variant of variantsForSum(sumOfSquares)) {
      found += 1;
      if (found === patternIndex) return { ...variant, patternIndex };
    }
  }
}

function nearestExperimentalMatch(frequencyHz) {
  return EXPERIMENTAL_MATCHES.reduce((best, candidate) => {
    return Math.abs(candidate.frequencyHz - frequencyHz) < Math.abs(best.frequencyHz - frequencyHz)
      ? candidate
      : best;
  });
}

function nearestSumOfSquares(target) {
  const center = Math.max(0, Math.round(target));
  for (let distance = 0; distance < Math.max(1200, center * 2 + 100); distance += 1) {
    const lower = center - distance;
    const upper = center + distance;
    if (lower >= 0 && findPairs(lower).length > 0) return lower;
    if (upper !== lower && findPairs(upper).length > 0) return upper;
  }
  return 1;
}

function chooseSquarePattern(frequencyHz, model, variant) {
  if (model === "calibrated") {
    const match = nearestExperimentalMatch(frequencyHz);
    return {
      ...patternByCatalogIndex(match.patternIndex),
      plate: "square",
      source: "calibrated",
      matchedFrequencyHz: match.frequencyHz,
    };
  }

  const plateLength = 0.241;
  const waveSpeed = 60;
  const target = ((2 * plateLength * frequencyHz) / waveSpeed) ** 2;
  const sumOfSquares = nearestSumOfSquares(target);
  const variants = variantsForSum(sumOfSquares);
  return {
    ...variants[variant % variants.length],
    plate: "square",
    source: "wave",
    targetSumOfSquares: target,
  };
}

function derivativeZero(n, m) {
  if (n === 0) return J0_DERIVATIVE_ZEROS[Math.min(m, J0_DERIVATIVE_ZEROS.length - 1)];
  return Math.max(0.1, (m + n / 2 + 0.25) * Math.PI);
}

function chooseCircularPattern(frequencyHz, variant) {
  const c = 33.143;
  let best = { score: Infinity, n: 0, m: 1, frequency: c * 4 };
  for (let n = 0; n <= 10; n += 1) {
    for (let m = 0; m <= 10; m += 1) {
      if (n === 0 && m === 0) continue;
      const predicted = c * (n + 2 * m) ** 2;
      const score = Math.abs(predicted - frequencyHz);
      if (score < best.score) best = { score, n, m, frequency: predicted };
    }
  }
  return {
    plate: "circle",
    source: "circular-law",
    n: best.n,
    m: best.m,
    zero: derivativeZero(best.n, best.m),
    variant,
    predictedFrequency: best.frequency,
  };
}

function choosePattern() {
  const frequencyHz = Math.max(1, Number(els.frequency.value) || 1);
  const variant = Math.max(0, Number(els.variant.value) || 0);
  if (els.plate.value === "circle") {
    return chooseCircularPattern(frequencyHz, variant);
  }
  return chooseSquarePattern(frequencyHz, els.model.value, variant);
}

function makeSegments(pattern, samples = 360) {
  const values = new Float64Array(samples * samples);
  const field = pattern.plate === "circle" ? circularField : squareField;

  for (let row = 0; row < samples; row += 1) {
    const y = -1 + (2 * row) / (samples - 1);
    for (let col = 0; col < samples; col += 1) {
      const x = -1 + (2 * col) / (samples - 1);
      values[row * samples + col] = field(x, y, pattern);
    }
  }

  const segments = [];
  const valueAt = (row, col) => values[row * samples + col];
  for (let row = 0; row < samples - 1; row += 1) {
    const y0 = -1 + (2 * row) / (samples - 1);
    const y1 = -1 + (2 * (row + 1)) / (samples - 1);
    for (let col = 0; col < samples - 1; col += 1) {
      const x0 = -1 + (2 * col) / (samples - 1);
      const x1 = -1 + (2 * (col + 1)) / (samples - 1);
      const corners = [
        { x: x0, y: y0, value: valueAt(row, col) },
        { x: x1, y: y0, value: valueAt(row, col + 1) },
        { x: x1, y: y1, value: valueAt(row + 1, col + 1) },
        { x: x0, y: y1, value: valueAt(row + 1, col) },
      ];
      if (corners.some((corner) => Number.isNaN(corner.value))) continue;
      const points = [];
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {
        const start = corners[a];
        const end = corners[b];
        if ((start.value <= 0 && end.value > 0) || (start.value > 0 && end.value <= 0)) {
          points.push(interpolate(start, end));
        }
      }
      if (points.length === 2) segments.push([points[0], points[1]]);
      if (points.length === 4) {
        segments.push([points[0], points[1]]);
        segments.push([points[2], points[3]]);
      }
    }
  }
  return segments;
}

function interpolate(a, b) {
  const denominator = a.value - b.value;
  const t = denominator === 0 ? 0.5 : a.value / denominator;
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
  };
}

function toCanvas(point, size, padding) {
  const drawable = size - padding * 2;
  return {
    x: padding + ((point.x + 1) / 2) * drawable,
    y: padding + ((1 - point.y) / 2) * drawable,
  };
}

function drawPattern() {
  const pattern = choosePattern();
  const segments = makeSegments(pattern);
  const canvas = els.patternCanvas;
  const ctx = canvas.getContext("2d");
  const size = canvas.width;
  const padding = Math.round(size * 0.055);

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#080806";
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.strokeStyle = "#f5f2e8";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const [a, b] of segments) {
    const p1 = toCanvas(a, size, padding);
    const p2 = toCanvas(b, size, padding);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
  }
  ctx.stroke();

  if (pattern.plate === "circle") {
    ctx.strokeStyle = "rgba(245, 242, 232, .25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, (size - padding * 2) / 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  state.lastPattern = pattern;
  state.lastSegments = segments;
  updateModeUi(pattern);
}

function updateModeUi(pattern) {
  const frequency = Number(els.frequency.value) || 0;
  els.currentFrequency.textContent = `${round(frequency, 2)} Hz`;
  els.currentNote.textContent = frequencyToNote(frequency);
  els.modelBadge.textContent = pattern.plate === "circle"
    ? "Redonda"
    : pattern.source === "calibrated"
      ? "Calibrado"
      : "Equacao";

  if (pattern.plate === "circle") {
    els.sumValue.textContent = `z=${round(pattern.zero, 3)}`;
    els.modesValue.textContent = `(n=${pattern.n}, m=${pattern.m})`;
    els.signsValue.textContent = pattern.variant % 2 === 0 ? "cos" : "sin";
  } else {
    els.sumValue.textContent = String(pattern.sumOfSquares);
    els.modesValue.textContent = pattern.pairs.map(([n, m]) => `(${n}, ${m})`).join(" ");
    els.signsValue.textContent = `[${pattern.signs.map((sign) => sign > 0 ? "+" : "-").join(", ")}]`;
  }
}

function frequencyToNote(frequencyHz) {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) return "";
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const midi = Math.round(69 + 12 * Math.log2(frequencyHz / 440));
  return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

function round(value, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function downloadSvg() {
  if (!state.lastPattern || state.lastSegments.length === 0) drawPattern();
  const size = 920;
  const padding = Math.round(size * 0.055);
  const pathData = state.lastSegments.map(([a, b]) => {
    const p1 = toCanvas(a, size, padding);
    const p2 = toCanvas(b, size, padding);
    return `M${p1.x.toFixed(2)} ${p1.y.toFixed(2)}L${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }).join("");
  const circle = state.lastPattern.plate === "circle"
    ? `<circle cx="${size / 2}" cy="${size / 2}" r="${(size - padding * 2) / 2}" fill="none" stroke="rgba(245,242,232,.25)" stroke-width="2"/>`
    : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="#080806"/><path d="${pathData}" fill="none" stroke="#f5f2e8" stroke-width="1.6" stroke-linecap="round"/>${circle}</svg>`;
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `chladni_${formatFileFrequency(Number(els.frequency.value) || 0)}hz.svg`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function formatFileFrequency(value) {
  return String(round(value, 2)).replace(".", "_");
}

async function analyzeAudio() {
  const file = els.audio.files[0];
  if (!file) {
    els.status.textContent = "Nenhum arquivo selecionado";
    return;
  }

  els.status.textContent = "Analisando...";
  const arrayBuffer = await file.arrayBuffer();
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const audioContext = new AudioContextClass();
  const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
  const mono = mixToMono(audioBuffer);
  const sampleRate = audioBuffer.sampleRate;
  const durationSeconds = mono.length / sampleRate;
  const top = clamp(Number(els.top.value) || 20, 1, 80);
  const minFrequency = Math.max(1, Number(els.minFreq.value) || 20);
  const maxFrequency = Math.max(minFrequency + 10, Number(els.maxFreq.value) || 5000);
  const parsedStartSeconds = parseTimeInput(els.startTime.value, 0);
  const parsedEndSeconds = parseTimeInput(els.endTime.value, durationSeconds);
  const startSeconds = clamp(parsedStartSeconds, 0, Math.max(0, durationSeconds - 0.05));
  const requestedEndSeconds = els.endTime.value.trim() === "" ? durationSeconds : parsedEndSeconds;
  const endSeconds = clamp(
    Number.isFinite(requestedEndSeconds) ? requestedEndSeconds : durationSeconds,
    startSeconds + 0.05,
    durationSeconds,
  );
  const startSample = Math.floor(startSeconds * sampleRate);
  const endSample = Math.min(mono.length, Math.ceil(endSeconds * sampleRate));
  const selectedMono = mono.slice(startSample, endSample);

  const spectrum = averageSpectrum(
    selectedMono,
    sampleRate,
    4096,
    2048,
    minFrequency,
    maxFrequency,
    startSeconds,
  );
  const rows = topPeaks(spectrum, top);
  state.lastAnalysis = rows;
  state.lastSpectrum = spectrum;
  renderFrequencyTable(rows);
  drawSpectrum(spectrum, rows);
  els.status.textContent = `${file.name} | ${formatTime(startSeconds)} - ${formatTime(endSeconds)}`;
  audioContext.close();
}

function mixToMono(audioBuffer) {
  const length = audioBuffer.length;
  const channels = audioBuffer.numberOfChannels;
  const mono = new Float32Array(length);
  for (let channel = 0; channel < channels; channel += 1) {
    const data = audioBuffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) mono[i] += data[i] / channels;
  }
  return mono;
}

function averageSpectrum(samples, sampleRate, fftSize, hopLength, minFrequency, maxFrequency, timeOffset = 0) {
  const binCount = fftSize / 2;
  const average = new Float64Array(binCount);
  const peakEnergy = new Float64Array(binCount);
  const peakFrame = new Uint32Array(binCount);
  const frameCount = Math.max(1, Math.floor(Math.max(1, samples.length - fftSize) / hopLength));
  const maxFrames = 900;
  const frameStep = Math.max(1, Math.ceil(frameCount / maxFrames));
  const window = hannWindow(fftSize);
  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);
  let usedFrames = 0;

  for (let frame = 0; frame < frameCount; frame += frameStep) {
    const offset = frame * hopLength;
    for (let i = 0; i < fftSize; i += 1) {
      real[i] = (samples[offset + i] || 0) * window[i];
      imag[i] = 0;
    }
    fft(real, imag);
    for (let bin = 0; bin < binCount; bin += 1) {
      const magnitude = Math.hypot(real[bin], imag[bin]);
      average[bin] += magnitude;
      if (magnitude > peakEnergy[bin]) {
        peakEnergy[bin] = magnitude;
        peakFrame[bin] = frame;
      }
    }
    usedFrames += 1;
  }

  for (let bin = 0; bin < binCount; bin += 1) average[bin] /= usedFrames;

  const rows = [];
  for (let bin = 1; bin < binCount; bin += 1) {
    const frequency = (bin * sampleRate) / fftSize;
    if (frequency >= minFrequency && frequency <= maxFrequency) {
      rows.push({
        bin,
        frequency,
        energy: average[bin],
        peakTime: timeOffset + (peakFrame[bin] * hopLength) / sampleRate,
      });
    }
  }
  return { rows, sampleRate, fftSize, hopLength };
}

function hannWindow(size) {
  const window = new Float64Array(size);
  for (let i = 0; i < size; i += 1) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return window;
}

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wLenReal = Math.cos(angle);
    const wLenImag = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wReal = 1;
      let wImag = 0;
      for (let j = 0; j < len / 2; j += 1) {
        const uReal = real[i + j];
        const uImag = imag[i + j];
        const vReal = real[i + j + len / 2] * wReal - imag[i + j + len / 2] * wImag;
        const vImag = real[i + j + len / 2] * wImag + imag[i + j + len / 2] * wReal;
        real[i + j] = uReal + vReal;
        imag[i + j] = uImag + vImag;
        real[i + j + len / 2] = uReal - vReal;
        imag[i + j + len / 2] = uImag - vImag;
        const nextWReal = wReal * wLenReal - wImag * wLenImag;
        wImag = wReal * wLenImag + wImag * wLenReal;
        wReal = nextWReal;
      }
    }
  }
}

function topPeaks(spectrum, top) {
  const peaks = [];
  const rows = spectrum.rows;
  for (let i = 1; i < rows.length - 1; i += 1) {
    if (rows[i].energy > rows[i - 1].energy && rows[i].energy >= rows[i + 1].energy) {
      peaks.push(rows[i]);
    }
  }
  const pool = peaks.length > 0 ? peaks : rows;
  return pool
    .slice()
    .sort((a, b) => b.energy - a.energy)
    .slice(0, top)
    .map((row) => ({
      frequency: row.frequency,
      note: frequencyToNote(row.frequency),
      energy: row.energy,
      time: row.peakTime || 0,
    }));
}

function renderFrequencyTable(rows) {
  els.table.innerHTML = "";
  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${round(row.frequency, 2)}</td>
      <td>${row.note}</td>
      <td>${row.energy.toFixed(3)}</td>
      <td>${formatTime(row.time)}</td>
      <td><button type="button">Usar</button></td>
    `;
    tr.querySelector("button").addEventListener("click", () => {
      els.frequency.value = String(round(row.frequency, 2));
      drawPattern();
    });
    els.table.appendChild(tr);
  }
}

function drawSpectrum(spectrum, selectedRows = []) {
  const canvas = els.spectrumCanvas;
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const rows = spectrum?.rows || [];
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fffaf2";
  ctx.fillRect(0, 0, width, height);
  if (rows.length === 0) return;

  const maxEnergy = Math.max(...rows.map((row) => row.energy), 1);
  const minFrequency = rows[0].frequency;
  const maxFrequency = rows[rows.length - 1].frequency;
  const xFor = (frequency) => ((frequency - minFrequency) / (maxFrequency - minFrequency)) * (width - 24) + 12;
  const yFor = (energy) => height - 14 - (energy / maxEnergy) * (height - 28);

  ctx.strokeStyle = "#0b7c75";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  rows.forEach((row, index) => {
    const x = xFor(row.frequency);
    const y = yFor(row.energy);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = "#bd3b2f";
  for (const row of selectedRows) {
    const match = rows.reduce((best, current) => (
      Math.abs(current.frequency - row.frequency) < Math.abs(best.frequency - row.frequency) ? current : best
    ), rows[0]);
    ctx.beginPath();
    ctx.arc(xFor(match.frequency), yFor(match.energy), 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseTimeInput(value, fallbackSeconds) {
  const text = String(value ?? "").trim();
  if (!text) return fallbackSeconds;

  if (/^\d+([.,]\d+)?$/.test(text)) {
    return Number(text.replace(",", "."));
  }

  const parts = text.split(":").map((part) => part.trim());
  if (parts.length === 2 && parts.every((part) => /^\d+([.,]\d+)?$/.test(part))) {
    const minutes = Number(parts[0]);
    const seconds = Number(parts[1].replace(",", "."));
    return minutes * 60 + seconds;
  }

  if (parts.length === 3 && parts.every((part) => /^\d+([.,]\d+)?$/.test(part))) {
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    const seconds = Number(parts[2].replace(",", "."));
    return hours * 3600 + minutes * 60 + seconds;
  }

  throw new Error(`Tempo invalido: "${text}". Use MM:SS, HH:MM:SS ou segundos.`);
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const wholeSeconds = Math.floor(safeSeconds % 60);
  const fraction = safeSeconds - Math.floor(safeSeconds);
  const secondsText = fraction > 0.005
    ? `${String(wholeSeconds).padStart(2, "0")}.${String(Math.round(fraction * 10)).padStart(1, "0")}`
    : String(wholeSeconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${secondsText}`;
  }
  return `${String(minutes).padStart(2, "0")}:${secondsText}`;
}

els.generate.addEventListener("click", drawPattern);
els.download.addEventListener("click", downloadSvg);
els.analyze.addEventListener("click", () => {
  analyzeAudio().catch((error) => {
    els.status.textContent = error.message;
  });
});
els.audio.addEventListener("change", () => {
  els.status.textContent = els.audio.files[0]?.name || "Nenhum arquivo selecionado";
});
els.frequency.addEventListener("input", drawPattern);
els.plate.addEventListener("change", drawPattern);
els.model.addEventListener("change", drawPattern);
els.variant.addEventListener("input", drawPattern);

renderFrequencyTable([
  { frequency: 245, note: frequencyToNote(245), energy: 1, time: 0 },
  { frequency: 453, note: frequencyToNote(453), energy: .92, time: 0 },
  { frequency: 565, note: frequencyToNote(565), energy: .86, time: 0 },
  { frequency: 934, note: frequencyToNote(934), energy: .72, time: 0 },
  { frequency: 2160, note: frequencyToNote(2160), energy: .65, time: 0 },
  { frequency: 3163, note: frequencyToNote(3163), energy: .55, time: 0 },
]);
drawSpectrum({
  rows: Array.from({ length: 240 }, (_, index) => {
    const frequency = 40 + index * 14;
    const energy = Math.exp(-((frequency - 565) ** 2) / 120000)
      + .6 * Math.exp(-((frequency - 934) ** 2) / 180000)
      + .26 * Math.sin(index / 7) ** 2;
    return { frequency, energy };
  }),
}, []);
drawPattern();
