/** The style of a text: a size in whole pixels, a colour and a weight. */
export function textStyle(size: number, color: string, bold: boolean): string {
  return `font-size: ${Math.max(1, Math.round(size))}px; color: ${color}; font-weight: ${bold ? 'bold' : 'normal'};`;
}

/** What could end the address, or the style, too early. */
const escaped = (uri: string): string => uri.replace(/["'()\\\s]/g, (character) => `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`);

/** A square with round corners filled with a picture, if there is one: an icon would keep square corners. */
export function coverStyle(uri: string, size: number, radius: number): string {
  const picture = uri ? ` background-image: url("${escaped(uri)}"); background-size: cover;` : '';
  return `width: ${size}px; height: ${size}px; border-radius: ${radius}px;${picture}`;
}
