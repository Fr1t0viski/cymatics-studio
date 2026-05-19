const fs = require("fs");
const path = require("path");

const DEFAULT_PLATE_LENGTH_METERS = 0.241;
const DEFAULT_WAVE_SPEED_METERS_PER_SECOND = 60;
const DEFAULT_SIZE = 900;
const DEFAULT_SAMPLES = 520;

const EXPERIMENTAL_MATCHES = [
  { frequencyHz: 245, uncertaintyHz: 50, patternIndex: 21 },
  { frequencyHz: 453, uncertaintyHz: 50, patternIndex: 17 },
  { frequencyHz: 565, uncertaintyHz: 75, patternIndex: 33 },
  { frequencyHz: 647, uncertaintyHz: 75, patternIndex: 22 },
  { frequencyHz: 934, uncertaintyHz: 100, patternIndex: 62 },
  { frequencyHz: 2160, uncertaintyHz: 500, patternIndex: 52 },
  { frequencyHz: 3163, uncertaintyHz: 800, patternIndex: 233 },
];

function printHelp() {
  console.log(`
Uso:
  node generate_chladni_from_frequency.js <frequencia-hz> [opcoes]

Exemplos:
  node generate_chladni_from_frequency.js 565
  node generate_chladni_from_frequency.js 934 --output outputs/934hz.svg
  node generate_chladni_from_frequency.js 1200 --model wave-equation --wave-speed 70

Opcoes:
  --model <calibrated|wave-equation>
      calibrated: usa a tabela experimental da secao 4.2.3 e pega o padrao mais proximo.
      wave-equation: calcula S = (2Lf/c)^2 e escolhe o S mais proximo que seja soma de quadrados.
      Padrao: calibrated

  --output <arquivo.svg>
      Caminho do SVG de saida. Padrao: outputs/chladni_<frequencia>hz.svg

  --plate-length <metros>
      Comprimento L da placa quadrada. Padrao: 0.241

  --wave-speed <m/s>
      Velocidade de onda c usada pelo modelo wave-equation. Padrao: 60

  --variant <indice>
      Variante de sinais para o modelo wave-equation. Padrao: 0

  --samples <numero>
      Resolucao da malha numerica. Padrao: 520

  --size <pixels>
      Tamanho do SVG. Padrao: 900

  --color <cor>
      Cor da linha do padrao. Padrao: #f5f5f5
`);
}

function parseArgs(argv) {
  const args = {
    model: "calibrated",
    output: null,
    plateLength: DEFAULT_PLATE_LENGTH_METERS,
    waveSpeed: DEFAULT_WAVE_SPEED_METERS_PER_SECOND,
    variant: 0,
    samples: DEFAULT_SAMPLES,
    size: DEFAULT_SIZE,
    color: "#f5f5f5",
  };

  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    printHelp();
    process.exit(0);
  }

  args.frequency = Number(argv[0]);
  if (!Number.isFinite(args.frequency) || args.frequency < 0) {
    throw new Error("Informe uma frequencia valida em Hz, por exemplo: 565");
  }

  for (let i = 1; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];

    if (flag === "--model") {
      args.model = value;
      i += 1;
    } else if (flag === "--output") {
      args.output = value;
      i += 1;
    } else if (flag === "--plate-length") {
      args.plateLength = Number(value);
      i += 1;
    } else if (flag === "--wave-speed") {
      args.waveSpeed = Number(value);
      i += 1;
    } else if (flag === "--variant") {
      args.variant = Number.parseInt(value, 10);
      i += 1;
    } else if (flag === "--samples") {
      args.samples = Number.parseInt(value, 10);
      i += 1;
    } else if (flag === "--size") {
      args.size = Number.parseInt(value, 10);
      i += 1;
    } else if (flag === "--color") {
      args.color = value;
      i += 1;
    } else {
      throw new Error(`Opcao desconhecida: ${flag}`);
    }
  }

  if (!["calibrated", "wave-equation"].includes(args.model)) {
    throw new Error("--model deve ser calibrated ou wave-equation");
  }
  if (!Number.isFinite(args.plateLength) || args.plateLength <= 0) {
    throw new Error("--plate-length precisa ser maior que zero");
  }
  if (!Number.isFinite(args.waveSpeed) || args.waveSpeed <= 0) {
    throw new Error("--wave-speed precisa ser maior que zero");
  }
  if (!Number.isInteger(args.samples) || args.samples < 60) {
    throw new Error("--samples precisa ser um inteiro >= 60");
  }
  if (!Number.isInteger(args.size) || args.size < 120) {
    throw new Error("--size precisa ser um inteiro >= 120");
  }
  if (!Number.isInteger(args.variant) || args.variant < 0) {
    throw new Error("--variant precisa ser um inteiro >= 0");
  }

  if (!args.output) {
    args.output = path.join("outputs", `chladni_${formatFrequencyForFile(args.frequency)}hz.svg`);
  }

  return args;
}

function formatFrequencyForFile(frequency) {
  return String(frequency).replace(/[^0-9.]+/g, "").replace(".", "_");
}

function basis(value, mode) {
  if (mode % 2 === 0) {
    return Math.cos((mode * Math.PI * value) / 2);
  }
  return Math.sin((mode * Math.PI * value) / 2);
}

function fieldValue(x, y, pairs, signs) {
  let value = 0;
  for (let i = 0; i < pairs.length; i += 1) {
    const [n, m] = pairs[i];
    value += signs[i] * basis(x, n) * basis(y, m);
  }
  return value;
}

function findPairs(sumOfSquares) {
  const pairs = [];
  const root = Math.floor(Math.sqrt(sumOfSquares));
  for (let n = 0; n <= root; n += 1) {
    for (let m = 0; m <= root; m += 1) {
      if (n * n + m * m === sumOfSquares) {
        pairs.push([n, m]);
      }
    }
  }
  return pairs;
}

function generateSignCombinations(count) {
  if (count <= 0) {
    return [];
  }

  const signs = [];
  const total = 2 ** (count - 1);
  for (let mask = 0; mask < total; mask += 1) {
    const combo = [1];
    for (let i = 0; i < count - 1; i += 1) {
      const bit = (mask >> (count - 2 - i)) & 1;
      combo.push(bit ? -1 : 1);
    }
    signs.push(combo);
  }
  return signs;
}

function variantsForSumOfSquares(sumOfSquares) {
  const pairs = findPairs(sumOfSquares);
  const variants = [];

  for (const signs of generateSignCombinations(pairs.length)) {
    variants.push({ sumOfSquares, pairs, signs });
  }

  const nonZeroPairs = pairs.slice(1, -1);
  if (nonZeroPairs.length > 0) {
    for (const signs of generateSignCombinations(nonZeroPairs.length)) {
      variants.push({ sumOfSquares, pairs: nonZeroPairs, signs });
    }
  }

  return variants;
}

function patternByCatalogIndex(patternIndex) {
  let found = 0;

  for (let sumOfSquares = 0; ; sumOfSquares += 1) {
    const variants = variantsForSumOfSquares(sumOfSquares);
    for (const variant of variants) {
      found += 1;
      if (found === patternIndex) {
        return { ...variant, patternIndex };
      }
    }
  }
}

function nearestExperimentalMatch(frequencyHz) {
  return EXPERIMENTAL_MATCHES.reduce((best, candidate) => {
    const bestDistance = Math.abs(frequencyHz - best.frequencyHz);
    const candidateDistance = Math.abs(frequencyHz - candidate.frequencyHz);
    return candidateDistance < bestDistance ? candidate : best;
  });
}

function nearestSumOfSquares(target) {
  const center = Math.max(0, Math.round(target));
  const maxDistance = Math.max(1000, center * 2 + 100);

  for (let distance = 0; distance <= maxDistance; distance += 1) {
    const lower = center - distance;
    const upper = center + distance;

    if (lower >= 0 && findPairs(lower).length > 0) {
      return lower;
    }
    if (upper !== lower && findPairs(upper).length > 0) {
      return upper;
    }
  }

  throw new Error(`Nao encontrei soma de quadrados perto de ${target}`);
}

function choosePattern(args) {
  if (args.model === "calibrated") {
    const match = nearestExperimentalMatch(args.frequency);
    const pattern = patternByCatalogIndex(match.patternIndex);
    return {
      ...pattern,
      source: "calibrated",
      requestedFrequencyHz: args.frequency,
      matchedFrequencyHz: match.frequencyHz,
      matchedUncertaintyHz: match.uncertaintyHz,
    };
  }

  const targetSumOfSquares = ((2 * args.plateLength * args.frequency) / args.waveSpeed) ** 2;
  const sumOfSquares = nearestSumOfSquares(targetSumOfSquares);
  const variants = variantsForSumOfSquares(sumOfSquares);
  const variant = variants[args.variant % variants.length];

  return {
    ...variant,
    source: "wave-equation",
    requestedFrequencyHz: args.frequency,
    targetSumOfSquares,
    chosenVariant: args.variant % variants.length,
    variantCount: variants.length,
  };
}

function interpolatePoint(a, b) {
  const denominator = a.value - b.value;
  const t = denominator === 0 ? 0.5 : a.value / denominator;
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
  };
}

function contourSegments(pattern, samples) {
  const values = new Float64Array(samples * samples);

  for (let row = 0; row < samples; row += 1) {
    const y = -1 + (2 * row) / (samples - 1);
    for (let col = 0; col < samples; col += 1) {
      const x = -1 + (2 * col) / (samples - 1);
      values[row * samples + col] = fieldValue(x, y, pattern.pairs, pattern.signs);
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

      const intersections = [];
      const edges = [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
      ];

      for (const [start, end] of edges) {
        const a = corners[start];
        const b = corners[end];
        if ((a.value <= 0 && b.value > 0) || (a.value > 0 && b.value <= 0)) {
          intersections.push(interpolatePoint(a, b));
        }
      }

      if (intersections.length === 2) {
        segments.push([intersections[0], intersections[1]]);
      } else if (intersections.length === 4) {
        segments.push([intersections[0], intersections[1]]);
        segments.push([intersections[2], intersections[3]]);
      }
    }
  }

  return segments;
}

function toSvgCoordinate(point, size, padding) {
  const drawable = size - padding * 2;
  return {
    x: padding + ((point.x + 1) / 2) * drawable,
    y: padding + ((1 - point.y) / 2) * drawable,
  };
}

function buildSvg(pattern, args, segments) {
  const padding = Math.round(args.size * 0.055);
  const pathData = segments
    .map(([a, b]) => {
      const p1 = toSvgCoordinate(a, args.size, padding);
      const p2 = toSvgCoordinate(b, args.size, padding);
      return `M${p1.x.toFixed(2)} ${p1.y.toFixed(2)}L${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    })
    .join("");

  const metadata = [
    `requested_frequency_hz=${pattern.requestedFrequencyHz}`,
    `model=${pattern.source}`,
    `sum_of_squares=${pattern.sumOfSquares}`,
    `pairs=${JSON.stringify(pattern.pairs)}`,
    `signs=${JSON.stringify(pattern.signs)}`,
  ];

  if (pattern.patternIndex) {
    metadata.push(`catalog_pattern_index=${pattern.patternIndex}`);
  }
  if (pattern.matchedFrequencyHz !== undefined) {
    metadata.push(`matched_frequency_hz=${pattern.matchedFrequencyHz}`);
    metadata.push(`matched_uncertainty_hz=${pattern.matchedUncertaintyHz}`);
  }
  if (pattern.targetSumOfSquares !== undefined) {
    metadata.push(`target_sum_of_squares=${pattern.targetSumOfSquares}`);
    metadata.push(`variant=${pattern.chosenVariant + 1}/${pattern.variantCount}`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${args.size} ${args.size}" width="${args.size}" height="${args.size}" role="img">
  <title>Chladni pattern ${pattern.requestedFrequencyHz} Hz</title>
  <desc>${escapeXml(metadata.join("; "))}</desc>
  <rect width="100%" height="100%" fill="#050505"/>
  <path d="${pathData}" fill="none" stroke="${escapeXml(args.color)}" stroke-width="1.8" stroke-linecap="round"/>
</svg>
`;
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatPairs(pairs) {
  return pairs.map(([n, m]) => `(${n}, ${m})`).join(" ");
}

function formatSigns(signs) {
  return `[${signs.map((sign) => (sign > 0 ? "+" : "-")).join(", ")}]`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const pattern = choosePattern(args);
  const segments = contourSegments(pattern, args.samples);

  if (segments.length === 0) {
    throw new Error("O contorno z = 0 ficou vazio para esta frequencia/modo.");
  }

  const svg = buildSvg(pattern, args, segments);
  fs.mkdirSync(path.dirname(args.output), { recursive: true });
  fs.writeFileSync(args.output, svg, "utf8");

  console.log(`Imagem gerada: ${args.output}`);
  console.log(`Frequencia solicitada: ${args.frequency} Hz`);
  console.log(`Modelo: ${args.model}`);
  if (pattern.matchedFrequencyHz !== undefined) {
    console.log(`Frequencia fisica mais proxima no artigo: ${pattern.matchedFrequencyHz} +/- ${pattern.matchedUncertaintyHz} Hz`);
    console.log(`Padrao teorico do catalogo: #${pattern.patternIndex}`);
  }
  if (pattern.targetSumOfSquares !== undefined) {
    console.log(`S alvo pela equacao: ${pattern.targetSumOfSquares.toFixed(3)}`);
    console.log(`Variante: ${pattern.chosenVariant + 1}/${pattern.variantCount}`);
  }
  console.log(`S escolhido: ${pattern.sumOfSquares}`);
  console.log(`Modos: ${formatPairs(pattern.pairs)}`);
  console.log(`Sinais: ${formatSigns(pattern.signs)}`);
  console.log(`Segmentos desenhados: ${segments.length}`);
}

try {
  main();
} catch (error) {
  console.error(`Erro: ${error.message}`);
  process.exit(1);
}
