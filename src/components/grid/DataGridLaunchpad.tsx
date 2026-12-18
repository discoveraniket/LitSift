import type React from 'react';
import { useRef } from 'react';
import {
  FileSpreadsheet,
  FileCode,
  Plus,
  Layers,
  Upload,
  BookOpen,
  Cpu,
  BookmarkCheck,
} from 'lucide-react';
import type { GridColumn } from '../../services/gridStateService';

export interface ScientificTemplate {
  id: string;
  name: string;
  description: string;
  columns: GridColumn[];
}

export const SCIENTIFIC_TEMPLATES: ScientificTemplate[] = [
  {
    id: 'pico_review',
    name: 'Systematic Review (PICO)',
    description:
      'Population, Intervention, Comparison, Outcome, and Bias scoring',
    columns: [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      { id: 'population', name: 'Population / Sample', type: 'text' },
      { id: 'intervention', name: 'Intervention / Exposure', type: 'text' },
      { id: 'comparison', name: 'Comparison / Control', type: 'text' },
      { id: 'outcome', name: 'Primary Outcome', type: 'text' },
      { id: 'design', name: 'Study Design', type: 'text' },
      { id: 'bias', name: 'Risk of Bias', type: 'select' },
    ],
  },
  {
    id: 'benchmark_eval',
    name: 'Benchmark & Model Evaluation',
    description:
      'Task domain, datasets, baseline vs proposed method, and accuracy/F1 metrics',
    columns: [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      { id: 'domain', name: 'Task / Domain', type: 'text' },
      { id: 'dataset', name: 'Dataset / Benchmark', type: 'text' },
      { id: 'baseline', name: 'Baseline Method', type: 'text' },
      { id: 'proposed', name: 'Proposed Method', type: 'text' },
      { id: 'metric', name: 'Primary Metric', type: 'text' },
      { id: 'result', name: 'Score / Value', type: 'number' },
    ],
  },
  {
    id: 'corpus_meta',
    name: 'Corpus Metadata Matrix',
    description:
      'DOI, Clean Title, Corresponding Author, Affiliation, Journal, and Year',
    columns: [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      {
        id: 'author',
        name: 'Corresponding Author',
        type: 'text',
        isMetadata: true,
      },
      {
        id: 'institution',
        name: 'Author Institution',
        type: 'text',
        isMetadata: true,
      },
      { id: 'journal', name: 'Journal', type: 'text', isMetadata: true },
      { id: 'year', name: 'Publication Year', type: 'text', isMetadata: true },
      { id: 'notes', name: 'Screening Notes', type: 'text' },
    ],
  },
];

interface DataGridLaunchpadProps {
  onImportCsv: (file: File) => void;
  onImportSchema: (file: File) => void;
  onStartBlank: () => void;
  onPickCorpusFields: () => void;
  onSelectTemplate?: (template: ScientificTemplate) => void;
}

export const DataGridLaunchpad: React.FC<DataGridLaunchpadProps> = ({
  onImportCsv,
  onImportSchema,
  onStartBlank,
  onPickCorpusFields,
  onSelectTemplate,
}) => {
  const csvInputRef = useRef<HTMLInputElement>(null);
  const schemaInputRef = useRef<HTMLInputElement>(null);

  const handleCsvChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportCsv(file);
      e.target.value = '';
    }
  };

  const handleSchemaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportSchema(file);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (file.name.toLowerCase().endsWith('.csv')) {
      onImportCsv(file);
    } else if (file.name.toLowerCase().endsWith('.json')) {
      onImportSchema(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      className="h-full w-full flex items-center justify-center p-6 bg-[#1f1f1f] select-none overflow-y-auto"
    >
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleCsvChange}
      />
      <input
        ref={schemaInputRef}
        type="file"
        accept=".json,.csv"
        className="hidden"
        onChange={handleSchemaChange}
      />

      <div className="max-w-2xl w-full bg-[#181818] border border-[#2b2b2b] rounded-lg p-6 shadow-xl flex flex-col items-center text-center my-auto">
        <div className="w-10 h-10 rounded-md bg-[#242424] border border-[#333333] flex items-center justify-center mb-3">
          <FileSpreadsheet className="w-5 h-5 text-[#858585]" />
        </div>

        <h2 className="text-base font-medium text-white mb-1">
          Data Grid Workspace
        </h2>
        <p className="text-xs text-[#858585] mb-5 max-w-md">
          Synthesize structured experimental records, parameters, and literature
          measurements.
        </p>

        {/* 4 Action Cards Grid */}
        <div className="grid grid-cols-2 gap-2.5 w-full mb-4 text-left">
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="flex items-start space-x-3 p-3 rounded-md bg-[#202020] hover:bg-[#282828] border border-[#2d2d2d] hover:border-[#3c3c3c] transition-all cursor-pointer group"
          >
            <div className="p-2 rounded bg-[#272727] text-[#cccccc] group-hover:text-white">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#e0e0e0] group-hover:text-white">
                Import CSV
              </div>
              <div className="text-[11px] text-[#777777] leading-tight mt-0.5">
                Load records & infer columns
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => schemaInputRef.current?.click()}
            className="flex items-start space-x-3 p-3 rounded-md bg-[#202020] hover:bg-[#282828] border border-[#2d2d2d] hover:border-[#3c3c3c] transition-all cursor-pointer group"
          >
            <div className="p-2 rounded bg-[#272727] text-[#cccccc] group-hover:text-white">
              <FileCode className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#e0e0e0] group-hover:text-white">
                Import Schema
              </div>
              <div className="text-[11px] text-[#777777] leading-tight mt-0.5">
                Apply column definitions
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onStartBlank}
            className="flex items-start space-x-3 p-3 rounded-md bg-[#202020] hover:bg-[#282828] border border-[#2d2d2d] hover:border-[#3c3c3c] transition-all cursor-pointer group"
          >
            <div className="p-2 rounded bg-[#272727] text-[#cccccc] group-hover:text-white">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#e0e0e0] group-hover:text-white">
                Blank Matrix
              </div>
              <div className="text-[11px] text-[#777777] leading-tight mt-0.5">
                Build custom columns from scratch
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onPickCorpusFields}
            className="flex items-start space-x-3 p-3 rounded-md bg-[#202020] hover:bg-[#282828] border border-[#2d2d2d] hover:border-[#3c3c3c] transition-all cursor-pointer group"
          >
            <div className="p-2 rounded bg-[#272727] text-[#4ec9b0] group-hover:text-[#5eead4]">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#e0e0e0] group-hover:text-white">
                Corpus Fields
              </div>
              <div className="text-[11px] text-[#777777] leading-tight mt-0.5">
                Auto-link PMC & DOI metadata
              </div>
            </div>
          </button>
        </div>

        {/* Scientific Synthesis Templates Section */}
        {onSelectTemplate && (
          <div className="w-full text-left mb-4 pt-3 border-t border-[#2b2b2b]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6e7681] mb-2 px-0.5">
              General Research Templates
            </div>
            <div className="grid grid-cols-3 gap-2 w-full">
              {SCIENTIFIC_TEMPLATES.map((tmpl) => (
                <button
                  type="button"
                  key={tmpl.id}
                  onClick={() => onSelectTemplate(tmpl)}
                  className="flex flex-col items-start p-2.5 rounded-md bg-[#1e1e1e] hover:bg-[#262626] border border-[#2b2b2b] hover:border-[#383838] transition-all cursor-pointer text-left group"
                >
                  <div className="flex items-center space-x-1.5 mb-1 text-[#38bdf8]">
                    {tmpl.id === 'pico_review' && (
                      <BookOpen className="w-3.5 h-3.5" />
                    )}
                    {tmpl.id === 'benchmark_eval' && (
                      <Cpu className="w-3.5 h-3.5 text-[#e5c07b]" />
                    )}
                    {tmpl.id === 'corpus_meta' && (
                      <BookmarkCheck className="w-3.5 h-3.5 text-[#4ec9b0]" />
                    )}
                    <span className="text-xs font-medium text-white group-hover:text-[#38bdf8] truncate">
                      {tmpl.name}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#777777] line-clamp-2 leading-relaxed">
                    {tmpl.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="text-[11px] text-[#666666] flex items-center space-x-1.5 font-mono">
          <span>Tip:</span>
          <span>Drag and drop any .csv or .schema.json directly here</span>
        </div>
      </div>
    </div>
  );
};
