const RAD = Math.PI / 180;
/** 太陽がこれより低い時刻は、この高さになる時刻とみなす(rad)。ナイターでも北から照らさないため。 */
const LOWEST = 5 * RAD;

/** 太陽の方位(rad)。北が 0 で、東回り。t は UNIX 秒。地図の陰影に使う概算で、誤差は 1 度ほど。 */
export function sunAzimuth(t: number, lat: number, lon: number): number {
  // J2000.0 からの日数
  const days = t / 86400 - 10957.5;
  const anomaly = (357.53 + 0.9856 * days) * RAD;
  const mean = 280.46 + 0.98565 * days;
  const ecliptic = (mean + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = 23.44 * RAD;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const sidereal = (280.4606 + 360.985647 * days + lon) * RAD;
  // 南中からの角度(-π〜π)。午前は負。
  const raw = sidereal - ascension;
  const hour = Math.atan2(Math.sin(raw), Math.cos(raw));

  const phi = lat * RAD;
  const cos =
    (Math.sin(LOWEST) - Math.sin(phi) * Math.sin(declination)) /
    (Math.cos(phi) * Math.cos(declination));
  const limit = Math.acos(Math.max(-1, Math.min(1, cos)));
  const h = Math.max(-limit, Math.min(limit, hour));
  return (
    Math.PI +
    Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi))
  );
}
