const BIAS = 0x84;
const CLIP = 32635;

function encodeSample(sample: number): number {
  const sign = sample < 0 ? 0x80 : 0x00;
  const absVal = Math.min(Math.abs(sample), CLIP);
  const quantized = Math.floor(absVal / 256);
  const exponent = Math.floor(Math.log2(Math.max(1, quantized)));
  const mantissa = Math.floor(quantized / Math.pow(2, exponent)) - 1;
  const encoded = ~(sign | (exponent << 4) | mantissa) & 0xff;
  return encoded;
}

function decodeSample(mulaw: number): number {
  const inverted = ~mulaw & 0xff;
  const sign = inverted & 0x80;
  const exponent = (inverted >> 4) & 0x07;
  const mantissa = inverted & 0x0f;
  const sample = ((mantissa << 3) + BIAS) << exponent;
  return sign === 0 ? sample : -sample;
}

export function mulawToPcm(mulawBuffer: Buffer): Int16Array {
  const pcm = new Int16Array(mulawBuffer.length);
  for (let i = 0; i < mulawBuffer.length; i++) {
    pcm[i] = decodeSample(mulawBuffer[i]);
  }
  return pcm;
}

export function pcmToMulaw(pcmBuffer: Int16Array): Buffer {
  const mulaw = Buffer.alloc(pcmBuffer.length);
  for (let i = 0; i < pcmBuffer.length; i++) {
    mulaw[i] = encodeSample(pcmBuffer[i]);
  }
  return mulaw;
}

export function upsample8to48(pcm8k: Int16Array): Int16Array {
  const targetLen = pcm8k.length * 6;
  const out = new Int16Array(targetLen);
  for (let i = 0; i < pcm8k.length; i++) {
    const val = pcm8k[i];
    for (let j = 0; j < 6; j++) {
      out[i * 6 + j] = val;
    }
  }
  return out;
}

export function downsample24to8(pcm24k: Int16Array): Int16Array {
  const targetLen = Math.floor(pcm24k.length / 3);
  const out = new Int16Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    out[i] = pcm24k[i * 3];
  }
  return out;
}

export function base64ToBuffer(base64: string): Buffer {
  return Buffer.from(base64, "base64");
}

export function bufferToBase64(buf: Buffer): string {
  return buf.toString("base64");
}

export function processTwilioAudio(payload: string): Int16Array {
  const raw = base64ToBuffer(payload);
  const pcm8k = mulawToPcm(raw);
  return upsample8to48(pcm8k);
}

export function processDeepgramAudio(pcm24k: Int16Array): Buffer {
  const pcm8k = downsample24to8(pcm24k);
  return pcmToMulaw(pcm8k);
}
