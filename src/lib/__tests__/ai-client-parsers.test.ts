import { describe, expect, it } from 'vitest';
import { evaluateInputErrors } from '../ai/input-error-guard';
import { parseIndonesianLabText } from '../ai/lab-ocr-parser';
import {
    classifyVenomousAnimal,
    inferDominantColorHint,
} from '../ai/venomous-classifier';

describe('AI Client-Side Parsers (Lab OCR + Post-OCR Guard & PAGHBTB Classifier)', () => {
    it('extracts Indonesian lab fields from OCR text and validates through input-error-guard', () => {
        const sample = `
            HASIL LABORATORIUM
            Nama Pasien : Budi Santoso
            NIK : 3274011505950001
            Tanggal Periksa : 20/12/2026
            Trombosit : 85
            Hematokrit : 4,2
            Leukosit : 4200
            NS1 Dengue : POSITIF
            IgM : NEGATIF
            RDT Leptospira : NEGATIF
        `;
        const parsed = parseIndonesianLabText(sample);
        expect(parsed.nik).toBe('3274011505950001');
        expect(parsed.patientName).toBe('Budi Santoso');
        expect(parsed.testDateIso).toBe('2026-12-20');
        expect(parsed.plateletCount).toBe(85);
        expect(parsed.hematocrit).toBe(4.2);
        expect(parsed.ns1Result).toBe('POSITIF');
        expect(parsed.igmResult).toBe('NEGATIF');
        expect(parsed.rdtLeptoResult).toBe('NEGATIF');

        // Post-OCR guard catches decimal/unit mistakes before apply!
        const guard = evaluateInputErrors({
            module: 'DBD',
            values: {
                patientNik: parsed.nik,
                plateletCount: parsed.plateletCount,
                hematocrit: parsed.hematocrit,
            },
        });
        expect(guard.some((f) => f.code === 'UNIT_PLATELET_THOUSANDS')).toBe(true);
        expect(guard.some((f) => f.code === 'UNIT_HEMATOCRIT_DECIMAL')).toBe(true);
    });

    it('classifies West Java venomous animals with SABU Biosave flag & disclaimer', () => {
        const banded = inferDominantColorHint(120, 120, 120, true);
        expect(banded).toBe('BANDED_BLACK_WHITE');

        const weling = classifyVenomousAnimal({
            dominantColor: 'BANDED_BLACK_WHITE',
            pattern: 'STRIPED',
            habitat: 'WATER_EDGE',
            syndrome: 'NEUROTOXIC',
        });
        expect(weling.candidates[0].species).toBe('Bungarus candidus');
        expect(weling.candidates[0].sabuBiosaveCovered).toBe(true);
        expect(weling.disclaimer).toContain('Disclaimer Medis');

        const greenViper = classifyVenomousAnimal({
            dominantColor: 'GREEN',
            pattern: 'SOLID',
            habitat: 'TREE_BUSH',
            syndrome: 'HEMOTOXIC',
        });
        expect(greenViper.candidates[0].species).toBe('Trimeresurus albolabris');
        expect(greenViper.candidates[0].sabuBiosaveCovered).toBe(false);
    });
});
