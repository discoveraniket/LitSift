import React, { useRef } from 'react';
import { 
  FileSpreadsheet, 
  FileCode, 
  Plus, 
  Layers, 
  Upload 
} from 'lucide-react';

interface DataGridLaunchpadProps {
  onImportCsv: (file: File) => void;
  onImportSchema: (file: File) => void;
  onStartBlank: () => void;
  onPickCorpusFields: () => void;
}

export const DataGridLaunchpad: React.FC<DataGridLaunchpadProps> = ({
  onImportCsv,
  onImportSchema,
  onStartBlank,
  onPickCorpusFields,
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
      className="h-full w-full flex items-center justify-center p-6 bg-[#1f1f1f] select-none"
    >
      {/* Hidden file inputs for manual triggers */}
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

      <div className="max-w-xl w-full bg-[#181818] border border-[#2b2b2b] rounded-lg p-6 shadow-xl flex flex-col items-center text-center">
        {/* Subtle Icon Badge */}
        <div className="w-10 h-10 rounded-md bg-[#242424] border border-[#333333] flex items-center justify-center mb-3">
          <FileSpreadsheet className="w-5 h-5 text-[#858585]" />
        </div>

        <h2 className="text-base font-medium text-white mb-1">
          Data Grid Workspace
        </h2>
        <p className="text-xs text-[#858585] mb-6 max-w-md">
          Synthesize structured experimental records and literature measurements.
        </p>

        {/* 4 Action Cards Grid */}
        <div className="grid grid-cols-2 gap-2.5 w-full mb-5 text-left">
          {/* Tile 1: Import CSV */}
          <button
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

          {/* Tile 2: Import Schema Only */}
          <button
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
                Apply column templates
              </div>
            </div>
          </button>

          {/* Tile 3: Blank Matrix / Build from Scratch */}
          <button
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
                Build custom columns
              </div>
            </div>
          </button>

          {/* Tile 4: Pick PMC Environment Metadata */}
          <button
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
                Auto-link PMC & DOI fields
              </div>
            </div>
          </button>
        </div>

        {/* Drop zone indicator */}
        <div className="text-[11px] text-[#666666] flex items-center space-x-1.5 font-mono">
          <span>Tip:</span>
          <span>Drag and drop any .csv or .schema.json directly here</span>
        </div>
      </div>
    </div>
  );
};

export default DataGridLaunchpad;
