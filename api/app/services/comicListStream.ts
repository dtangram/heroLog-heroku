import { z } from 'zod';
import type { JsonValue } from '../types/json';

export interface ComicListParser {
  /** The objects that this piece of text completed, in order */
  feed: (text: string) => JsonValue[];
  /** True once the list's opening [ has been seen */
  readonly started: boolean;
  /** True once the list's closing ] has been seen */
  readonly finished: boolean;
}

const jsonSchema = z.json();

export const createComicListParser = (): ComicListParser => {
  let started = false;
  let finished = false;
  let depth = 0;          // braces open inside the list
  let inString = false;
  let escaped = false;
  let current = '';       // the object being read

  const feed = (text: string): JsonValue[] => {
    const done: JsonValue[] = [];
    for (const char of text) {
      if (finished) break;
      if (!started) {
        if (char === '[') started = true;
        continue;
      }
      if (depth === 0) {
        // Between objects: only an object start or the list's end matters
        if (char === '{') {
          depth = 1;
          current = char;
        } else if (char === ']') {
          finished = true;
        }
        continue;
      }

      current += char;
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            const value = jsonSchema.safeParse(JSON.parse(current));
            if (value.success) done.push(value.data);
          } catch {
            // A malformed object is skipped; the rest of the list still counts
          }
          current = '';
        }
      }
    }
    return done;
  };

  return {
    feed,
    get started() { return started; },
    get finished() { return finished; },
  };
};