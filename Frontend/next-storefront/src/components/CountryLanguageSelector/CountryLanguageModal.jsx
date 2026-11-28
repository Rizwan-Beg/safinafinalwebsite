"use client";
import React, { useContext } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Check } from 'lucide-react';
import { CurrencyContext } from '../../context/CurrencyContext';

const CountryLanguageModal = () => {
  const { isSelectorOpen, closeSelector, regions, selectedRegion, selectRegion } = useContext(CurrencyContext);

  return (
    <AnimatePresence>
      {isSelectorOpen && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
          onClick={closeSelector}
          role="dialog"
          aria-modal="true"
          aria-label="Select region and currency"
        >
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[280px] max-h-[80vh] bg-white rounded-sm shadow-2xl border border-black/10 flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-black/8 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[#7A0C13] font-semibold">
                Select Region & Currency
              </span>
              <button
                type="button"
                onClick={closeSelector}
                aria-label="Close region selector"
                className="p-1 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar py-2">
              <div className="flex flex-col">
                {regions.map((region) => {
                  const isSelected = selectedRegion.code === region.code;
                  return (
                    <button
                      key={region.code}
                      onClick={() => selectRegion(region.code)}
                      className={`flex items-center gap-3 px-4 py-1.5 text-left transition-colors ${
                        isSelected 
                          ? 'bg-[#FFE5E6]/30' 
                          : 'hover:bg-gray-50'
                      }`}
                    >
                      <span className="text-lg drop-shadow-sm">{region.flag}</span>
                      <span className={`text-xs ${isSelected ? 'font-medium text-[#4a0807]' : 'font-light text-gray-600'}`}>
                        {region.name} | {region.symbol}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default CountryLanguageModal;
