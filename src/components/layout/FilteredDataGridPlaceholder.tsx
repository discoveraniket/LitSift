import React from 'react';
import { Table2, Filter, Layers, Database } from 'lucide-react';

export const FilteredDataGridPlaceholder: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col h-full bg-[#181818] font-sans text-xs overflow-hidden select-none">
      {/* Mock Table Header Row */}
      <div className="h-[28px] px-3 bg-[#1c1c1c] border-b border-[#2b2b2b] flex items-center justify-between flex-shrink-0 text-[11px] text-[#888888]">
        <div className="flex items-center space-x-6 w-full max-w-4xl text-[10px] font-semibold tracking-wider text-[#777777] uppercase">
          <span className="w-8 text-center">#</span>
          <span className="w-64">Paper Title</span>
          <span className="w-36">Authors</span>
          <span className="w-16">Year</span>
          <span className="w-24">Relevance</span>
          <span className="w-20">Status</span>
          <span className="flex-1">Screening Summary</span>
        </div>

        <div className="flex items-center space-x-2 text-[10px] text-[#666666] flex-shrink-0">
          <Filter className="w-3 h-3 text-[#555555]" />
          <span>Criteria: None</span>
        </div>
      </div>

      {/* Placeholder Body / Empty State */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#555555]">
        <div className="w-12 h-12 rounded-xl bg-[#1c1c1c] border border-[#2b2b2b] flex items-center justify-center mb-3 text-[#888888]">
          <Table2 className="w-6 h-6 text-[#a78bfa]" />
        </div>
        <h4 className="text-sm font-medium text-[#cccccc] mb-1">Filtered Literature Grid</h4>
        <p className="max-w-md text-xs text-[#777777] leading-relaxed mb-4">
          This panel displays filtered literature records based on your active query, inclusion/exclusion criteria, or agent synthesis.
        </p>
        <div className="flex items-center space-x-4 text-[11px] text-[#666666]">
          <span className="flex items-center space-x-1.5">
            <Layers className="w-3.5 h-3.5 text-[#555555]" />
            <span>TanStack Table v8 Ready</span>
          </span>
          <span className="text-[#333333]">•</span>
          <span className="flex items-center space-x-1.5">
            <Database className="w-3.5 h-3.5 text-[#555555]" />
            <span>Dexie.js v4 Sync Ready</span>
          </span>
        </div>
      </div>
    </div>
  );
};

export default FilteredDataGridPlaceholder;
