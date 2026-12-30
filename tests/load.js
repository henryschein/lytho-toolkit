// Runs the extension's scripts outside a browser. Returns their globals.
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

export function load(...files) {
    const context = createContext({ console, URL });
    for (const file of files) runInContext(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), context, { filename: file });
    return context;
}

// Values from another context have other prototypes, which deepEqual minds
export const plain = value => JSON.parse(JSON.stringify(value));
