export function drawGarlandoFigure(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  height: number,
): void {
  const s = height / 62;
  const ox = cx - 32 * s;
  const oy = cy - 32 * s;
  const x = (vx: number) => ox + vx * s;
  const y = (vy: number) => oy + vy * s;

  ctx.save();
  if (typeof ctx.bezierCurveTo !== 'function') {
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x(32), y(3));
  ctx.bezierCurveTo(x(35.2), y(3), x(36.6), y(5.8), x(36.6), y(8.8));
  ctx.bezierCurveTo(x(36.6), y(11.4), x(35.6), y(13.2), x(35), y(14.2));
  ctx.bezierCurveTo(x(34.8), y(14.8), x(35), y(15.6), x(35.5), y(16.1));
  ctx.lineTo(x(40.5), y(18));
  ctx.bezierCurveTo(x(41.5), y(18.5), x(42), y(19.8), x(42), y(21.5));
  ctx.lineTo(x(42), y(27.5));
  ctx.bezierCurveTo(x(42), y(29.8), x(41.2), y(31.6), x(40), y(32.8));
  ctx.lineTo(x(39.2), y(35));
  ctx.bezierCurveTo(x(39.2), y(37.5), x(38.9), y(39.5), x(38.4), y(41.2));
  ctx.lineTo(x(36.9), y(46.8));
  ctx.lineTo(x(36.4), y(50.8));
  ctx.lineTo(x(37.1), y(51.3));
  ctx.bezierCurveTo(x(37.5), y(51.6), x(37.7), y(52.1), x(37.7), y(52.8));
  ctx.lineTo(x(37.7), y(59.5));
  ctx.bezierCurveTo(x(37.7), y(60.3), x(37.1), y(61), x(36.3), y(61));
  ctx.lineTo(x(27.7), y(61));
  ctx.bezierCurveTo(x(26.9), y(61), x(26.3), y(60.3), x(26.3), y(59.5));
  ctx.lineTo(x(26.3), y(52.8));
  ctx.bezierCurveTo(x(26.3), y(52.1), x(26.5), y(51.6), x(26.9), y(51.3));
  ctx.lineTo(x(27.6), y(50.8));
  ctx.lineTo(x(27.1), y(46.8));
  ctx.lineTo(x(25.6), y(41.2));
  ctx.bezierCurveTo(x(25.1), y(39.5), x(24.8), y(37.5), x(24.8), y(35));
  ctx.lineTo(x(24), y(32.8));
  ctx.bezierCurveTo(x(22.8), y(31.6), x(22), y(29.8), x(22), y(27.5));
  ctx.lineTo(x(22), y(21.5));
  ctx.bezierCurveTo(x(22), y(19.8), x(22.5), y(18.5), x(23.5), y(18));
  ctx.lineTo(x(28.5), y(16.1));
  ctx.bezierCurveTo(x(29), y(15.6), x(29.2), y(14.8), x(29), y(14.2));
  ctx.bezierCurveTo(x(28.4), y(13.2), x(27.4), y(11.4), x(27.4), y(8.8));
  ctx.bezierCurveTo(x(27.4), y(5.8), x(28.8), y(3), x(32), y(3));
  ctx.closePath();

  ctx.fillStyle = '#9FE870';
  ctx.fill();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = Math.max(1, 2.2 * s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawBrandLogo(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    fontSize: number;
    kickerColor: string;
    pickerColor: string;
    align?: 'left' | 'center';
  },
): void {
  const { x, y, fontSize, kickerColor, pickerColor, align = 'center' } = opts;
  ctx.save();
  ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const kickerW = ctx.measureText('кикер').width;
  const pickerW = ctx.measureText('пикер').width;
  const figureH = fontSize * 1.35;
  const figureW = figureH * (26 / 62);
  const gap = Math.max(3, fontSize * 0.2);
  const totalW = kickerW + gap + figureW + gap + pickerW;

  let bx = align === 'center' ? x - totalW / 2 : x;

  ctx.fillStyle = kickerColor;
  ctx.fillText('кикер', bx, y);
  bx += kickerW + gap;

  drawGarlandoFigure(ctx, bx + figureW / 2, y, figureH);
  bx += figureW + gap;

  ctx.fillStyle = pickerColor;
  ctx.fillText('пикер', bx, y);
  ctx.restore();
}
