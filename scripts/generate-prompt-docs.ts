#!/usr/bin/env npx tsx
/**
 * Generate Prompt Documentation from Registry
 * Run with: npx tsx scripts/generate-prompt-docs.ts
 */

import {
  promptRegistry,
  baselinePrompts,
  listPromptsByTag,
} from '../src/prompts/registry';

function generateMarkdown(): string {
  const lines: string[] = [
    '# litsift Prompt Registry Documentation',
    '',
    '> Auto-generated from `src/prompts/registry.ts`. Do not edit manually.',
    '',
    `**Generated:** ${new Date().toISOString()}`,
    `**Total Prompts:** ${Object.keys(promptRegistry).length}`,
    '',
    '---',
    '',
    '## Prompt Index',
    '',
  ];

  // Group by tags
  const allTags = new Set<string>();
  for (const meta of Object.values(promptRegistry)) {
    for (const tag of meta.tags) {
      allTags.add(tag);
    }
  }

  for (const tag of Array.from(allTags).sort()) {
    const prompts = listPromptsByTag(tag);
    if (prompts.length > 0) {
      lines.push(
        `### ${tag.charAt(0).toUpperCase() + tag.slice(1)} (${prompts.length})`,
      );
      lines.push('');
      for (const id of prompts) {
        const meta = promptRegistry[id];
        lines.push(`- **${meta.id}** v${meta.version} — ${meta.description}`);
      }
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');

  // Detailed entries
  lines.push('## Detailed Prompt Specifications');
  lines.push('');

  for (const [id, meta] of Object.entries(promptRegistry)) {
    lines.push(`### ${meta.id}`);
    lines.push('');
    lines.push(`- **Version:** ${meta.version}`);
    lines.push(`- **Description:** ${meta.description}`);
    lines.push(`- **Tags:** ${meta.tags.join(', ')}`);
    lines.push(
      `- **Parameters:** ${meta.paramNames.length > 0 ? meta.paramNames.join(', ') : '(none)'}`,
    );
    lines.push('');

    // Show baseline if available
    if (id === 'agent.system.localIterative') {
      lines.push('**Baseline Prompt (meta-tooling only):**');
      lines.push('');
      lines.push('```text');
      lines.push(baselinePrompts.localIterative);
      lines.push('```');
      lines.push('');
    } else if (id === 'agent.system.frontierDense') {
      lines.push('**Baseline Prompt (no tools):**');
      lines.push('');
      lines.push('```text');
      lines.push(baselinePrompts.frontierDense);
      lines.push('```');
      lines.push('');
    }

    lines.push('---');
    lines.push('');
  }

  // Usage examples
  lines.push('## Usage Examples');
  lines.push('');
  lines.push('### Importing Prompts');
  lines.push('');
  lines.push('```typescript');
  lines.push('import {');
  lines.push('  buildLocalIterativeSystemPrompt,');
  lines.push('  buildFrontierDenseSystemPrompt,');
  lines.push('  buildStructuredExtractionPrompt,');
  lines.push('  DEFAULT_GEMINI_SYSTEM_PROMPT,');
  lines.push('  LOCAL_ITERATIVE_BASELINE_PROMPT,');
  lines.push('  FRONTIER_DENSE_BASELINE_PROMPT,');
  lines.push("} from '../prompts';");
  lines.push('```');
  lines.push('');

  lines.push('### Using Registry Directly');
  lines.push('');
  lines.push('```typescript');
  lines.push(
    "import { promptRegistry, getPrompt, getPromptMetadata } from '../prompts/registry';",
  );
  lines.push('');
  lines.push('// Get template function');
  lines.push("const template = getPrompt('extraction.structured');");
  lines.push(
    'const prompt = template(contract, documentSource, paperDoi, priorErrors);',
  );
  lines.push('');
  lines.push('// Get metadata');
  lines.push("const meta = getPromptMetadata('agent.system.localIterative');");
  lines.push('console.log(meta.version, meta.tags);');
  lines.push('```');
  lines.push('');

  lines.push('### In Strategies (Agent Loop)');
  lines.push('');
  lines.push('```typescript');
  lines.push('// LocalIterativeStrategy.ts');
  lines.push(
    "import { buildLocalIterativeSystemPrompt, LOCAL_ITERATIVE_BASELINE_PROMPT } from '../../prompts';",
  );
  lines.push('');
  lines.push('getSystemPrompt(availableTools) {');
  lines.push(
    '  return buildLocalIterativeSystemPrompt({ tools: availableTools });',
  );
  lines.push('}');
  lines.push('```');
  lines.push('');

  lines.push('### In Extraction Sub-Agent');
  lines.push('');
  lines.push('```typescript');
  lines.push('// extractionSubAgent.ts');
  lines.push("import { buildStructuredExtractionPrompt } from '../prompts';");
  lines.push('');
  lines.push('const prompt = buildStructuredExtractionPrompt({');
  lines.push('  contract,');
  lines.push('  documentSource: docSource,');
  lines.push('  paperDoi,');
  lines.push('  priorErrors,');
  lines.push('});');
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

// Write to docs/specs/prompts.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const outputPath = path.join(__dirname, '..', 'docs', 'specs', 'prompts.md');
const content = generateMarkdown();

fs.writeFileSync(outputPath, content);
console.log(`Generated: ${outputPath}`);
