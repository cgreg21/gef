/** Control characters are rejected: they would corrupt a one-line label. */
const hasControlCharacter = (text: string): boolean =>
    [...text].some(character => character.charCodeAt(0) < 0x20 || character.charCodeAt(0) === 0x7f);

export function formatClock(date: {format(pattern: string): string | null}, pattern: string): string {
    if (!pattern.trim() || pattern.length > 256 || hasControlCharacter(pattern))
        throw new RangeError('Le format doit tenir sur une ligne de 1 à 256 caractères.');
    const text = date.format(pattern);
    if (!text?.trim() || hasControlCharacter(text))
        throw new Error('Format de date et d’heure invalide. Exemple : %d/%m/%Y %H:%M');
    return text;
}

export function clockFormatNeedsSeconds(pattern: string): boolean {
    return /%[-_0^#]*[EO]?[cfrsSTX+]/.test(pattern.replace(/%%/g, ''));
}
