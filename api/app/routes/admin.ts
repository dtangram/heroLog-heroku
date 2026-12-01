import { Router, Response } from 'express';
import { requireAccount, AuthRequest } from '../middleware/auth';
import { isAdmin, requireAdmin } from '../middleware/admin';
import { evalRunResults, listEvalRuns } from '../services/searchEvalStore';
import type { EvalRunRow } from '../services/searchEvalStore';
import { summarizeSearchCalls, tokenCost, tokenPrices } from '../services/searchMetrics';
import type { SearchSummaryRow } from '../services/searchMetrics';
import type { CaseResult } from '../services/searchEval';
import type { ApiResult } from '../types/api';

const router = Router();

/** Real searches shown on Search Quality: the last 30 days */
export const SEARCH_CALL_REPORT_DAYS = 30;

interface AccessReply extends ApiResult {
  isAdmin?: boolean;
}

interface SearchQualityReply extends ApiResult {
  /** Eval runs, newest first */
  runs?: EvalRunRow[];
  /** The newest run's scores for each test search */
  latestResults?: CaseResult[];
  /** Real searches by model and prompt version, with an estimated cost when prices are set */
  searchCalls?: Array<SearchSummaryRow & { costUsd: number | null }>;
  searchCallDays?: number;
}

// GET /admin/access: whether to show the signed-in user the admin links
router.get('/access', requireAccount, (req: AuthRequest, res: Response<AccessReply>) => {
  res.json({ success: true, isAdmin: isAdmin(req.user?.id) });
});

// GET /admin/search-quality: eval history and real-world search numbers, for admins only
router.get('/search-quality', requireAccount, requireAdmin, async (_req: AuthRequest, res: Response<SearchQualityReply>) => {
  try {
    const [runs, calls] = await Promise.all([listEvalRuns(), summarizeSearchCalls(SEARCH_CALL_REPORT_DAYS)]);
    const latestResults = runs[0] ? (await evalRunResults(runs[0].id)) ?? [] : [];
    const prices = tokenPrices();
    res.json({
      success: true,
      runs,
      latestResults,
      searchCalls: calls.map(row => ({
        ...row,
        costUsd: prices ? tokenCost(row.inputTokens, row.outputTokens, prices) : null,
      })),
      searchCallDays: SEARCH_CALL_REPORT_DAYS,
    });
  } catch (error) {
    console.error('❌ Search quality error:', error);
    res.status(500).json({ success: false, error: 'Search quality could not be loaded' });
  }
});

export default router;