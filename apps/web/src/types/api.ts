export type SourceTypeDTO = "folder" | "zip";
export type SmartAlbumStatusDTO = "active" | "hidden" | "review_pending";
export type SmartAlbumSourceEngineDTO = "rule" | "ai" | "manual";
export type SmartAlbumRuleScopeDTO = "albumName" | "sourcePath" | "parentPath" | "assetFileName";
export type SmartAlbumRuleMatchModeDTO = "contains" | "equals" | "prefix" | "suffix" | "regex";
export type SmartAlbumRuleActionDTO = "assignSmartAlbum" | "mergeAlias" | "exclude";
export type SmartAlbumAiModeDTO = "assist" | "auto_low_risk" | "full_auto";
export type PageTransitionModeDTO = "page" | "normal";

export type PaginationDTO = {
  page: number;
  pageSize: number;
  total: number;
  /** 游标分页：下一页游标，null 表示没有更多；不支持游标的接口不返回此字段 */
  nextCursor?: string | null;
};

export type LibraryRootDTO = {
  id: string;
  name: string;
  path: string;
  enabled: boolean;
  lastScannedAt: string | null;
};

export type AlbumListItemDTO = {
  scanStatus?: 'ready' | 'error';
  errorMessage?: string | null;
  id: string;
  name: string;
  sourceType: SourceTypeDTO;
  assetCount: number;
  coverUrl: string | null;
  isFavorite: boolean;
  updatedAt: string;
};

export type DirectoryAlbumNodeDTO = {
  id: string;
  name: string;
  kind: "directory" | "album";
  libraryRootId: string;
  relativePath: string;
  albumId: string | null;
  sourceType: SourceTypeDTO | null;
  assetCount: number;
  coverUrl: string | null;
  updatedAt: string | null;
  childCount: number;
};

export type DirectoryAlbumBreadcrumbDTO = {
  name: string;
  libraryRootId: string | null;
  relativePath: string;
};

export type DirectoryAlbumsDTO = {
  current: {
    name: string;
    libraryRootId: string | null;
    relativePath: string;
  };
  breadcrumbs: DirectoryAlbumBreadcrumbDTO[];
  items: DirectoryAlbumNodeDTO[];
};

export type AlbumDetailDTO = {
  id: string;
  name: string;
  sourceType: SourceTypeDTO;
  assetCount: number;
  coverAssetId: string | null;
  isFavorite: boolean;
  updatedAt: string;
};

export type AssetListItemDTO = {
  id: string;
  name: string;
  extension: string;
  width: number | null;
  height: number | null;
  sortIndex: number;
  thumbnailUrl: string;
  originalUrl: string;
};

export type AssetDetailDTO = {
  id: string;
  albumId: string;
  name: string;
  extension: string;
  width: number | null;
  height: number | null;
  sortIndex: number;
  thumbnailUrl: string;
  originalUrl: string;
};

export type AlbumAssetsDTO = {
  album: {
    id: string;
    name: string;
    assetCount: number;
    isFavorite: boolean;
    updatedAt: string;
    /** 图库根与相对路径：详情页左侧「目录」用它定位当前图集 */
    libraryRootId?: string;
    libraryRootName?: string;
    relativePath?: string;
    /** 图集所在目录（相对图库根），用于列同级图集 */
    parentRelativePath?: string;
  };
  items: AssetListItemDTO[];
  pagination: PaginationDTO;
};

export type AlbumsListDTO = {
  items: AlbumListItemDTO[];
  pagination: PaginationDTO;
};

export type RecentAlbumsDTO = {
  items: AlbumListItemDTO[];
};

export type UserRoleDTO = 'admin' | 'viewer';

export type UserDTO = {
  id: string;
  username: string;
  role: UserRoleDTO;
  disabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LoginResponseDTO = {
  username: string;
  role: UserRoleDTO;
  user: UserDTO;
  expiresAt: string;
};

export type ScanTaskStatus = "pending" | "running" | "completed" | "failed";

export type ScanResultDTO = {
  failureCount?: number;
  outcome?: 'complete' | 'partial' | 'failed';
  taskId: string;
  status: ScanTaskStatus;
  libraryRootId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  albumsDiscovered: number;
  assetsDiscovered: number;
};

export type SystemConfigDTO = {
  id: string;
  enablePolling: boolean;
  pollingInterval: number;
  preloadBefore: number;
  preloadAfter: number;
  /** 外网默认画质 */
  defaultImageQualityPreset: "low" | "balanced" | "high" | "original";
  /** 内网默认画质 */
  lanImageQualityPreset: "low" | "balanced" | "high" | "original";
  pageTransitionMode: PageTransitionModeDTO;
  albumListItemMinWidthMobile: number;
  albumListItemMinWidthDesktop: number;
  albumDetailItemMinWidthMobile: number;
  albumDetailItemMinWidthDesktop: number;
  createdAt: string;
  updatedAt: string;
};

export type SmartAlbumListItemDTO = {
  id: string;
  name: string;
  coverUrl: string | null;
  /** 前 4 个成员图集的封面（拼贴用），不足 4 个时前端退回单张 coverUrl */
  coverUrls?: string[];
  albumCount: number;
  assetCount: number;
  status: SmartAlbumStatusDTO;
  updatedAt: string;
};

export type SmartAlbumsListDTO = {
  items: SmartAlbumListItemDTO[];
  pagination: PaginationDTO;
};

export type SmartAlbumDetailDTO = {
  id: string;
  name: string;
  coverUrl: string | null;
  albumCount: number;
  assetCount: number;
  sourceSummary: string | null;
  status: SmartAlbumStatusDTO;
  updatedAt: string;
};

export type SmartAlbumMemberDTO = {
  albumId: string;
  name: string;
  sourceType: SourceTypeDTO;
  assetCount: number;
  coverUrl: string | null;
  isFavorite: boolean;
  updatedAt: string;
  sourceEngine: SmartAlbumSourceEngineDTO;
  confidence: number;
};

export type SmartAlbumMembersListDTO = {
  items: SmartAlbumMemberDTO[];
};

export type SmartAlbumRuleNormalizeOptionsDTO = {
  trimSpaces?: boolean;
  normalizeCase?: boolean;
  stripSequenceNo?: boolean;
  stripDate?: boolean;
  stripPageStats?: boolean;
  stripSizeStats?: boolean;
};

export type SmartAlbumRuleDTO = {
  id: string;
  name: string;
  enabled: boolean;
  sourceEngine: SmartAlbumSourceEngineDTO;
  priority: number;
  scope: SmartAlbumRuleScopeDTO;
  matchMode: SmartAlbumRuleMatchModeDTO;
  patterns: string[];
  normalizeOptions: SmartAlbumRuleNormalizeOptionsDTO;
  action: SmartAlbumRuleActionDTO;
  targetName: string | null;
  targetNameTemplate: string | null;
  minAlbumCount: number;
  minConfidence: number;
  generatedNormalizedKey: string | null;
  generatedConfidence: number | null;
  generatedReason: string | null;
  generatedRunId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SmartAlbumRuleListDTO = {
  items: SmartAlbumRuleDTO[];
};

export type SmartAlbumAiConfigDTO = {
  id: string;
  enabled: boolean;
  mode: SmartAlbumAiModeDTO;
  provider: "openai";
  apiEndpoint: string;
  apiModel: string;
  hasApiToken: boolean;
  apiTokenMasked: string | null;
  minConfidenceAutoApply: number;
  minClusterAlbumCount: number;
  maxSuggestionsPerRun: number;
  allowAliasMerge: boolean;
  allowCrossRootGrouping: boolean;
  excludedTokens: string[];
  preferredScopes: SmartAlbumRuleScopeDTO[];
  reviewRequiredBelowConfidence: number;
  createdAt: string;
  updatedAt: string;
};

export type SmartAlbumAiConnectionTestDTO = {
  success: boolean;
  message: string;
  endpoint: string;
  model: string;
  latencyMs: number;
};

export type SmartAlbumRuleTestResultDTO = {
  rule: SmartAlbumRuleDTO;
  matchedAlbums: Array<{
    albumId: string;
    name: string;
    targetName: string;
  }>;
};

export type SmartAlbumRebuildResultDTO = {
  smartAlbumsDiscovered: number;
  membersDiscovered: number;
};

export type SmartAlbumRebuildTaskDTO = {
  taskId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  result: SmartAlbumRebuildResultDTO | null;
};

export type AlbumFavoriteDTO = {
  albumId: string;
  isFavorite: boolean;
};

export type AlbumShareDTO = {
  token: string;
  password: string;
  shareUrl: string;
  expiresAt: string;
};

export type ManagedAlbumShareDTO = {
  id: string;
  albumId: string;
  albumName: string;
  albumCoverUrl: string | null;
  albumAssetCount: number;
  token: string;
  shareUrl: string;
  expiresAt: string;
  createdAt: string;
};

export type ManagedAlbumSharesDTO = {
  items: ManagedAlbumShareDTO[];
};

/** 访问令牌由服务端写入 HttpOnly Cookie，前端不接触。 */
export type SharedAlbumAuthDTO = {
  token: string;
  albumId: string;
  name: string;
  expiresAt: string;
  /** 服务端按访问者 IP 判定的内网 / 外网（不含 IP） */
  network?: "lan" | "wan";
};

export type AlbumProgressDTO = {
  assetId: string;
  /** 0 基页序；由服务端资产 sortIndex - 1 校验。 */
  assetIndex: number;
  total: number;
  updatedAt: string;
  finished: boolean;
};

/** 继续阅读列表过滤已读完的图集；单图集 progress 仍返回 finished=true。 */
export type ContinueReadingDTO = { album: AlbumListItemDTO; progress: AlbumProgressDTO };
