export function describeResult({mode, correct, answered}) {
  const title = mode === 'day' ? 'Игра дня' : 'Викторина';
  const score = `${correct} из ${answered}`;
  return {title, score, message:`«Исторический архив» · ${title}\nМой результат — ${score} верных ответов.`};
}

export async function makeStoryImage({title, score}, illustrationUrl) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable');

  const background = context.createLinearGradient(0,0,720,1280);
  background.addColorStop(0,'#fffcf4');
  background.addColorStop(1,'#e8dfcb');
  context.fillStyle = background;
  context.fillRect(0,0,720,1280);
  context.strokeStyle = '#d9cfbd';
  context.lineWidth = 2;
  context.strokeRect(38,142,644,918);
  context.textAlign = 'center';
  context.fillStyle = '#243a33';
  context.font = 'bold 46px "Noto Serif", Georgia, serif';
  context.fillText('Исторический архив',360,230,590);
  context.font = '30px "Noto Sans", Arial, sans-serif';
  context.fillText(title,360,288,590);

  const illustration = new Image();
  illustration.src = illustrationUrl;
  try {
    await illustration.decode();
  } catch {
    // The score remains usable if the illustration could not be loaded.
  }
  if (illustration.naturalWidth) context.drawImage(illustration,110,304,500,500);

  context.fillStyle = '#315449';
  context.font = 'bold 98px "Noto Serif", Georgia, serif';
  context.fillText(score,360,920,580);
  context.font = '30px "Noto Sans", Arial, sans-serif';
  context.fillText('Верные ответы',360,980,580);
  return canvas.toDataURL('image/jpeg',0.9).split(',')[1];
}
