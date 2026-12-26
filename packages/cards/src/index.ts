/**
 * The card pipeline: decklist parsing, the Scryfall client and cache, conversion to engine
 * definitions with support status, deck validation (M4). Overrides and the
 * grammar grow in M5 and M6.
 */

export * from './build/index';
export * from './convert/index';
export {
  fromGoldenCard,
  type GoldenCard,
  type GoldenFace,
  type GoldenGroup,
  goldenGroup,
  goldenKey,
  goldenLine,
  parseGolden,
  toGoldenCard,
} from './corpus/golden';
export {
  CARD_DATA_COMMENT_MARKER,
  CARD_DATA_ENCODING,
  CARD_DATA_SUMMARY,
  cardDataBlock,
  cardDataPayload,
  cardDataText,
  ISSUE_CARD_SOURCE,
  parseCardDataText,
  WORKFLOW_CARD_SOURCE,
} from './corpus/issue-block';
export * from './decklist/index';
export * from './precon/index';
export {
  AI_REPORT_COMMENT_MAX,
  AI_REPORT_ENCODING,
  AI_REPORT_FORMAT,
  AI_REPORT_SUMMARY,
  type AiReport,
  aiReportBlock,
  aiReportPayload,
  aiReportText,
  type GameRecord,
  lightDeck,
  parseAiReportText,
  type ReplayDeck,
  type ReplayEmblem,
  type ReplayStep,
  replayCard,
  replayDeckSchema,
  reportComment,
} from './replay/ai-report';
export {
  CLAUDE_TEXT_MAX,
  type ClaudeCall,
  type ClaudeDisagreement,
  type ClaudeFollowed,
  type ClaudeGameRecord,
  type ClaudeSwitch,
  type ClaudeTrigger,
  claudeRecordSchema,
  claudeText,
} from './replay/claude-record';
export {
  HISTORY_FILE_KIND,
  HISTORY_FILE_NAME,
  HISTORY_GAME_FORMAT,
  HISTORY_HUMAN_SEAT,
  type HistoryFile,
  type HistoryGame,
  type HistoryResult,
  historyFileText,
  historyGameText,
  type ParsedHistoryGame,
  parseHistoryFileText,
  parseHistoryGame,
} from './replay/game-history';
export {
  GAME_REPORT_FORMAT,
  GAME_REPORT_SUMMARY,
  type GameReport,
  gameReportBlock,
  gameReportPayload,
  gameReportText,
  parseGameReportText,
} from './replay/game-report';
export * from './scryfall/index';
export type * from './types';
export { RULE_FAMILIES, UNPARSED_REASONS } from './types';
export * from './validate/index';
export { PARSER_VERSION } from './version';
