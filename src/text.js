import { createTextLayer } from './document.js';

const DEFAULT_STYLE = Object.freeze({
  fontFamily: 'Arial, sans-serif',
  fontSize: 48,
  fontWeight: 400,
  italic: false,
  color: '#20242c',
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
  opacity: 1
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function validColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function graphemes(value) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return [...segmenter.segment(value)].map(item => item.segment);
  }
  return Array.from(value);
}

function fallbackMeasure(value, fontSize) {
  return graphemes(value).length * fontSize * 0.6;
}

function measureLine(value, measureText, fontSize, letterSpacing) {
  const measured = typeof measureText === 'function'
    ? measureText(value)
    : fallbackMeasure(value, fontSize);
  const width = typeof measured === 'number' ? measured : Number(measured?.width);
  const safeWidth = Number.isFinite(width) ? width : fallbackMeasure(value, fontSize);
  return safeWidth + Math.max(0, graphemes(value).length - 1) * letterSpacing;
}

function splitLongWord(word, maxWidth, measureText, fontSize, letterSpacing) {
  const result = [];
  let current = '';
  for (const character of graphemes(word)) {
    const candidate = current + character;
    if (current && measureLine(candidate, measureText, fontSize, letterSpacing) > maxWidth) {
      result.push(current);
      current = character;
    } else {
      current = candidate;
    }
  }
  if (current || result.length === 0) result.push(current);
  return result;
}

function wrapParagraph(paragraph, maxWidth, measureText, fontSize, letterSpacing) {
  if (paragraph.length === 0) return [''];
  if (!Number.isFinite(maxWidth) || measureLine(paragraph, measureText, fontSize, letterSpacing) <= maxWidth) {
    return [paragraph];
  }

  const lines = [];
  let current = '';
  const tokens = paragraph.split(/(\s+)/u).filter(token => token.length > 0);

  for (const token of tokens) {
    if (/^\s+$/u.test(token)) {
      if (current && measureLine(current + token, measureText, fontSize, letterSpacing) <= maxWidth) {
        current += token;
      }
      continue;
    }

    const candidate = current + token;
    if (!current || measureLine(candidate, measureText, fontSize, letterSpacing) <= maxWidth) {
      if (!current && measureLine(token, measureText, fontSize, letterSpacing) > maxWidth) {
        const pieces = splitLongWord(token, maxWidth, measureText, fontSize, letterSpacing);
        lines.push(...pieces.slice(0, -1));
        current = pieces.at(-1) ?? '';
      } else {
        current = candidate;
      }
      continue;
    }

    lines.push(current.trimEnd());
    current = '';
    if (measureLine(token, measureText, fontSize, letterSpacing) > maxWidth) {
      const pieces = splitLongWord(token, maxWidth, measureText, fontSize, letterSpacing);
      lines.push(...pieces.slice(0, -1));
      current = pieces.at(-1) ?? '';
    } else {
      current = token;
    }
  }

  if (current || lines.length === 0) lines.push(current.trimEnd());
  return lines;
}

export function normalizeTextLayer(input = {}, documentWidth = 1400, documentHeight = 900) {
  const widthLimit = Number.isFinite(documentWidth) && documentWidth > 0 ? documentWidth : 1400;
  const heightLimit = Number.isFinite(documentHeight) && documentHeight > 0 ? documentHeight : 900;
  const width = clamp(finiteOr(input.width, 480), 1, widthLimit);
  const height = clamp(finiteOr(input.height, 160), 1, heightLimit);
  const x = clamp(finiteOr(input.x, 0), 0, Math.max(0, widthLimit - width));
  const y = clamp(finiteOr(input.y, 0), 0, Math.max(0, heightLimit - height));
  const requestedFontSize = finiteOr(input.fontSize, DEFAULT_STYLE.fontSize);
  const fontSize = clamp(requestedFontSize > 0 ? requestedFontSize : DEFAULT_STYLE.fontSize, 1, 2048);
  const fontWeight = Number.isInteger(Number(input.fontWeight))
    && Number(input.fontWeight) >= 100 && Number(input.fontWeight) <= 900
    ? Number(input.fontWeight)
    : DEFAULT_STYLE.fontWeight;
  const requestedLineHeight = finiteOr(input.lineHeight, DEFAULT_STYLE.lineHeight);
  const lineHeight = clamp(requestedLineHeight >= 0.5 ? requestedLineHeight : DEFAULT_STYLE.lineHeight, 0.5, 4);
  const opacity = Number.isFinite(input.opacity) && input.opacity >= 0 && input.opacity <= 1
    ? input.opacity
    : DEFAULT_STYLE.opacity;
  const align = ['left', 'center', 'right'].includes(input.align) ? input.align : DEFAULT_STYLE.align;
  const fontFamily = typeof input.fontFamily === 'string' && input.fontFamily.trim()
    ? input.fontFamily.trim()
    : DEFAULT_STYLE.fontFamily;
  const color = validColor(input.color) ? input.color.toLowerCase() : DEFAULT_STYLE.color;

  return createTextLayer({
    ...input,
    id: typeof input.id === 'string' && input.id ? input.id : `text-${Date.now().toString(36)}`,
    text: typeof input.text === 'string' ? input.text : 'Texto',
    x,
    y,
    width,
    height,
    rotation: finiteOr(input.rotation, 0),
    fontFamily,
    fontSize,
    fontWeight,
    italic: typeof input.italic === 'boolean' ? input.italic : DEFAULT_STYLE.italic,
    color,
    align,
    lineHeight,
    letterSpacing: finiteOr(input.letterSpacing, DEFAULT_STYLE.letterSpacing),
    visible: typeof input.visible === 'boolean' ? input.visible : true,
    opacity,
    locked: typeof input.locked === 'boolean' ? input.locked : false
  });
}

export function layoutText(text, style = {}, measureText = null) {
  const content = typeof text === 'string' ? text : String(text ?? '');
  const fontSize = clamp(finiteOr(style.fontSize, DEFAULT_STYLE.fontSize), 1, 2048);
  const lineHeight = fontSize * clamp(finiteOr(style.lineHeight, DEFAULT_STYLE.lineHeight), 0.5, 4);
  const letterSpacing = finiteOr(style.letterSpacing, DEFAULT_STYLE.letterSpacing);
  const maxWidth = Number.isFinite(style.width) && style.width > 0 ? style.width : Infinity;
  const paragraphs = content.split(/\r\n|\r|\n/u);
  const lines = paragraphs.flatMap(paragraph =>
    wrapParagraph(paragraph, maxWidth, measureText, fontSize, letterSpacing)
  );
  const widths = lines.map(line => measureLine(line, measureText, fontSize, letterSpacing));
  return {
    lines,
    lineHeight,
    width: widths.length ? Math.max(...widths) : 0,
    height: Math.max(1, lines.length) * lineHeight
  };
}

function fontString(layer) {
  const style = layer.italic ? 'italic ' : '';
  return `${style}${layer.fontWeight} ${layer.fontSize}px ${layer.fontFamily}`;
}

function lineStartX(align, width, lineWidth) {
  if (align === 'center') return -width / 2 + (width - lineWidth) / 2;
  if (align === 'right') return width / 2 - lineWidth;
  return -width / 2;
}

function drawManuallySpacedLine(context, line, x, y, letterSpacing) {
  let cursor = x;
  for (const character of graphemes(line)) {
    context.fillText(character, cursor, y);
    const measured = Number(context.measureText?.(character)?.width);
    const advance = Number.isFinite(measured) ? measured : 0;
    cursor += advance + letterSpacing;
  }
}

export function drawTextLayer(context, textLayer, {applyOpacity = true} = {}) {
  if (!context || typeof context.save !== 'function' || typeof context.fillText !== 'function') {
    throw new TypeError('A Canvas 2D context is required to render text.');
  }
  const layer = normalizeTextLayer(textLayer, Math.max(textLayer.x + textLayer.width, 1), Math.max(textLayer.y + textLayer.height, 1));
  const layout = layoutText(layer.text, layer, value => context.measureText?.(value) ?? fallbackMeasure(value, layer.fontSize));
  const supportsNativeLetterSpacing = 'letterSpacing' in context;

  context.save();
  try {
    context.translate(layer.x + layer.width / 2, layer.y + layer.height / 2);
    context.rotate(layer.rotation);
    if (applyOpacity) context.globalAlpha = layer.opacity;
    context.fillStyle = layer.color;
    context.font = fontString(layer);
    context.textBaseline = 'top';
    context.textAlign = supportsNativeLetterSpacing ? layer.align : 'left';

    if (supportsNativeLetterSpacing) {
      context.letterSpacing = `${layer.letterSpacing}px`;
    }

    layout.lines.forEach((line, index) => {
      const lineWidth = measureLine(line, value => context.measureText?.(value) ?? fallbackMeasure(value, layer.fontSize), layer.fontSize, layer.letterSpacing);
      const x = supportsNativeLetterSpacing
        ? (layer.align === 'left' ? -layer.width / 2 : layer.align === 'center' ? 0 : layer.width / 2)
        : lineStartX(layer.align, layer.width, lineWidth);
      const y = -layer.height / 2 + index * layout.lineHeight;
      if (supportsNativeLetterSpacing || layer.letterSpacing === 0) {
        context.fillText(line, x, y);
      } else {
        drawManuallySpacedLine(context, line, x, y, layer.letterSpacing);
      }
    });
  } finally {
    context.restore();
  }
}
