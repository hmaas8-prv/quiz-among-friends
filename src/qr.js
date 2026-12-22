const VERSION = 5;
const SIZE = 17 + 4 * VERSION;
const DATA_CODEWORDS = 108;
const EC_CODEWORDS = 26;

const exp = new Uint8Array(512);
const log = new Uint8Array(256);
let value = 1;
for (let index = 0; index < 255; index += 1) {
  exp[index] = value;
  log[value] = index;
  value <<= 1;
  if (value & 0x100) value ^= 0x11d;
}
for (let index = 255; index < 512; index += 1) exp[index] = exp[index - 255];

function multiply(left, right) {
  return left && right ? exp[log[left] + log[right]] : 0;
}

function generator(degree) {
  let polynomial = [1];
  for (let index = 0; index < degree; index += 1) {
    const next = new Array(polynomial.length + 1).fill(0);
    for (let part = 0; part < polynomial.length; part += 1) {
      next[part] ^= polynomial[part];
      next[part + 1] ^= multiply(polynomial[part], exp[index]);
    }
    polynomial = next;
  }
  return polynomial.slice(1);
}

function errorCorrection(data) {
  const coefficients = generator(EC_CODEWORDS);
  const remainder = new Array(EC_CODEWORDS).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let index = 0; index < EC_CODEWORDS; index += 1) remainder[index] ^= multiply(coefficients[index], factor);
  }
  return remainder;
}

function appendBits(bits, value, count) {
  for (let index = count - 1; index >= 0; index -= 1) bits.push((value >>> index) & 1);
}

function encodeData(text) {
  const bytes = Array.from(Buffer.from(text, "utf8"));
  if (bytes.length > 106) throw new Error("QR_TEXT_TOO_LONG");
  const bits = [];
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, 8);
  for (const byte of bytes) appendBits(bits, byte, 8);
  for (let index = 0; index < Math.min(4, DATA_CODEWORDS * 8 - bits.length); index += 1) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let index = 0; index < bits.length; index += 8) data.push(parseInt(bits.slice(index, index + 8).join(""), 2));
  let pad = 0;
  while (data.length < DATA_CODEWORDS) data.push((pad++ % 2) ? 0x11 : 0xec);
  return data.concat(errorCorrection(data));
}

function createMatrix(text) {
  const modules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
  const fixed = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
  const set = (row, column, dark) => {
    if (row >= 0 && row < SIZE && column >= 0 && column < SIZE) {
      modules[row][column] = dark;
      fixed[row][column] = true;
    }
  };
  const finder = (top, left) => {
    for (let row = -1; row <= 7; row += 1) {
      for (let column = -1; column <= 7; column += 1) {
        const dark = row >= 0 && row <= 6 && column >= 0 && column <= 6 && (row === 0 || row === 6 || column === 0 || column === 6 || (row >= 2 && row <= 4 && column >= 2 && column <= 4));
        set(top + row, left + column, dark);
      }
    }
  };
  finder(0, 0);
  finder(SIZE - 7, 0);
  finder(0, SIZE - 7);
  for (let index = 8; index < SIZE - 8; index += 1) {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  }
  const alignment = (centerRow, centerColumn) => {
    if (fixed[centerRow][centerColumn]) return;
    for (let row = -2; row <= 2; row += 1) {
      for (let column = -2; column <= 2; column += 1) set(centerRow + row, centerColumn + column, Math.max(Math.abs(row), Math.abs(column)) !== 1);
    }
  };
  for (const row of [6, 30]) for (const column of [6, 30]) alignment(row, column);
  for (let index = 0; index < 15; index += 1) {
    const verticalRow = index < 6 ? index : index < 8 ? index + 1 : SIZE - 15 + index;
    set(verticalRow, 8, false);
    const horizontalColumn = index < 8 ? SIZE - index - 1 : index < 9 ? 7 : 15 - index - 1;
    set(8, horizontalColumn, false);
  }
  set(SIZE - 8, 8, true);

  const codewords = encodeData(text);
  const dataBits = [];
  for (const byte of codewords) appendBits(dataBits, byte, 8);
  let bitIndex = 0;
  let upward = true;
  for (let right = SIZE - 1; right > 0; right -= 2) {
    if (right === 6) right -= 1;
    for (let step = 0; step < SIZE; step += 1) {
      const row = upward ? SIZE - 1 - step : step;
      for (let offset = 0; offset < 2; offset += 1) {
        const column = right - offset;
        if (fixed[row][column]) continue;
        const bit = bitIndex < dataBits.length ? dataBits[bitIndex++] : 0;
        modules[row][column] = Boolean(bit ^ (((row + column) % 2 === 0) ? 1 : 0));
      }
    }
    upward = !upward;
  }

  const formatData = 0b01000;
  let remainder = formatData << 10;
  for (let bit = 14; bit >= 10; bit -= 1) if ((remainder >>> bit) & 1) remainder ^= 0x537 << (bit - 10);
  const format = ((formatData << 10) | remainder) ^ 0x5412;
  for (let index = 0; index < 15; index += 1) {
    const dark = Boolean((format >>> index) & 1);
    const verticalRow = index < 6 ? index : index < 8 ? index + 1 : SIZE - 15 + index;
    modules[verticalRow][8] = dark;
    const horizontalColumn = index < 8 ? SIZE - index - 1 : index < 9 ? 7 : 15 - index - 1;
    modules[8][horizontalColumn] = dark;
  }
  modules[SIZE - 8][8] = true;
  return modules;
}

function qrSvg(text) {
  const matrix = createMatrix(text);
  const quiet = 4;
  const dimension = SIZE + quiet * 2;
  const paths = [];
  for (let row = 0; row < SIZE; row += 1) {
    for (let column = 0; column < SIZE; column += 1) if (matrix[row][column]) paths.push(`M${column + quiet} ${row + quiet}h1v1h-1z`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dimension} ${dimension}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${paths.join("")}" fill="#000"/></svg>`;
}

module.exports = { createMatrix, qrSvg };
