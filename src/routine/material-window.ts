export function materialWindow(now: Date) {
  const sg = new Date(now.getTime() + 8 * 3600000);
  return sg.getUTCHours() * 60 + sg.getUTCMinutes() >= 365;
}
