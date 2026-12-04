import { randomInt } from "node:crypto";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generateRequestToken() {
  // Guaranteed letters and digits; shuffle so their positions are unpredictable.
  const characters = [alphabet[randomInt(24)], alphabet[24 + randomInt(8)]];
  while (characters.length < 6) characters.push(alphabet[randomInt(alphabet.length)]);
  for (let index = characters.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [characters[index], characters[other]] = [characters[other], characters[index]];
  }
  return characters.join("");
}
