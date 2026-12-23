// Rapport de lecture des conditions : docs/rapport-conditions.md
// Usage : npm run rapport
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { GameData } from '../src/engine/types';
import { QuestGraph } from '../src/logic/questGraph';
import { reportMarkdown } from '../src/logic/report';
import { World } from '../src/logic/world';

const data = JSON.parse(readFileSync('data/game-data.json', 'utf8')) as GameData;
const world = new World(data.world!, data);
const md = reportMarkdown(data.gameVersion, world, new QuestGraph(world));
mkdirSync('docs', { recursive: true });
writeFileSync('docs/rapport-conditions.md', md);
console.log(md);
