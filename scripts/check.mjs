// Quick sanity check: every file the extension refers to exists, and every script parses.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { getSection } from './changelog.mjs';

const problems = [];
const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
const scripts = manifest.content_scripts.flatMap(entry => entry.js);
const styles = manifest.content_scripts.flatMap(entry => entry.css || []);

const referenced = new Set([
    ...scripts,
    ...styles,
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon)
]);
for (const file of referenced) {
    if (!existsSync(file)) problems.push(`manifest.json refers to a missing file: ${file}`);
}

for (const folder of ['.', 'features', 'options', 'popup', 'shared']) {
    const files = readdirSync(folder, { recursive: folder !== '.' }).map(name => name.replaceAll('\\', '/'));
    for (const file of files.filter(name => name.endsWith('.js'))) {
        const path = folder === '.' ? file : `${folder}/${file}`;
        if (folder === 'features' && !scripts.includes(path)) {
            problems.push(`${path} is not listed in manifest.json`);
        }
        try {
            // --input-type keeps these classic scripts from being parsed as modules
            execFileSync(process.execPath, ['--check', '--input-type=commonjs', '-'], {
                input: readFileSync(path), stdio: ['pipe', 'pipe', 'pipe']
            });
        } catch (error) {
            problems.push(`${path} does not parse:\n${error.stderr}`);
        }
    }
}

// This repository is public: people's details belong in the settings, not the code
const listed = ['.', 'docs', 'features', 'options', 'popup', 'scripts', 'shared', 'tests'].flatMap(folder =>
    readdirSync(folder, { recursive: folder !== '.', withFileTypes: true })
        .filter(entry => entry.isFile() && /\.(js|mjs|json|md|html|css)$/.test(entry.name))
        .map(entry => `${entry.parentPath}/${entry.name}`));
for (const file of listed) {
    if (/\w@henryschein\.com/i.test(readFileSync(file, 'utf8')) && !file.replaceAll('\\', '/').includes('tests/')) {
        problems.push(`${file} contains an email address`);
    }
}

if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
    problems.push(`Version must look like 1.2.3, found ${manifest.version}`);
}
if (!getSection(manifest.version)) {
    problems.push(`CHANGELOG.md has no notes for ${manifest.version}`);
}

if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
}
console.log(`OK: version ${manifest.version}`);
