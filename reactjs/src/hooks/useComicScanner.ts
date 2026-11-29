import { useState, useCallback } from 'react';
import { z } from 'zod';
import API from '../API';

export interface ScanResult {
  comicBookTitle?: string;
  title?: string;
  comicIssue: string;
  comicBookVolume: string;
  volume?: string;
  comicBookYear: string;
  year?: string;
  comicBookPublisher: string;
  /** Creator credits read from the cover; empty when not printed */
  author?: string;
  penciler?: string;
  inker?: string;
  coverartist?: string;
  /** "regular" or "variant", as the scanner read it */
  type: string;
  confidence: number;
}

const scanResultSchema = z.object({
  comicBookTitle: z.string().optional(),
  title: z.string().optional(),
  comicIssue: z.string(),
  comicBookVolume: z.string(),
  volume: z.string().optional(),
  comicBookYear: z.string(),
  year: z.string().optional(),
  comicBookPublisher: z.string(),
  author: z.string().optional(),
  penciler: z.string().optional(),
  inker: z.string().optional(),
  coverartist: z.string().optional(),
  type: z.string(),
  confidence: z.number(),
});

/** The scanner's reply: the result under `data`, or an error */
const scanReplySchema = z.object({
  success: z.boolean(),
  data: scanResultSchema.nullish(),
  error: z.string().optional(),
});

export const useComicScanner = () => {
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string>('');

  const scanCover = useCallback(async (imageUrl: string): Promise<ScanResult | null> => {
    if (!imageUrl) {
      setScanError('Please upload a cover image first');
      return null;
    }

    setIsScanning(true);
    setScanError('');

    try {
      console.log('🔍 Scanning cover:', imageUrl);

      const response = await API.post('/ai/scan-comic-cover', {
        imageUrl
      });

      const reply = scanReplySchema.safeParse(response);
      if (reply.success) {
        if (reply.data.success && reply.data.data) {
          console.log('✅ Scan successful:', reply.data.data);
          return reply.data.data;
        }
        const errorMsg = reply.data.error || 'Scan failed';
        console.error('❌ Scan failed:', errorMsg);
        setScanError(errorMsg);
        return null;
      }
      
      const errorMsg = 'Could not parse scan response';
      console.error('❌ Scan failed:', errorMsg);
      setScanError(errorMsg);
      return null;

    } catch (error) {
      console.error('❌ Scan error:', error);
      const errorMsg = error instanceof Error 
        ? error.message 
        : 'Failed to scan cover. Please try again.';
      setScanError(errorMsg);
      return null;
    } finally {
      setIsScanning(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setScanError('');
  }, []);

  return {
    scanCover,
    isScanning,
    scanError,
    clearError
  };
};