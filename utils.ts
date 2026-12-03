export const formatReset = (resetDate: Date, now = new Date()): string => {
  const time = resetDate.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const isToday = resetDate.toDateString() === now.toDateString();
  if (isToday) return `Resets at ${time}`;

  const weekday = resetDate.toLocaleDateString('en-US', { weekday: 'short' });
  return `Resets ${weekday} ${time}`;
}

export const humanize = (key: string) => {
  const s = key.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
