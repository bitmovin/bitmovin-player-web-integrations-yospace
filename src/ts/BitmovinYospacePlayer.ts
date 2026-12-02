import type {
  AdaptationAPI,
  AudioQuality,
  AudioTrack,
  DownloadedAudioData,
  DownloadedVideoData,
  DrmAPI,
  LogLevel,
  LowLatencyAPI,
  MetadataType,
  PlayerAPI,
  PlayerBufferAPI,
  PlayerConfig,
  PlayerEvent,
  PlayerEventCallback,
  PlayerManifestAPI,
  PlayerType,
  QueryParameters,
  SegmentMap,
  Snapshot,
  SourceConfig,
  StaticPlayerAPI,
  StreamType,
  SupportedTechnologyMode,
  Technology,
  Thumbnail,
  TimeMode,
  TimeRange,
  VideoQuality,
  ViewMode,
  ViewModeOptions,
} from 'bitmovin-player/modules/bitmovinplayer-core';
import { InternalBitmovinYospacePlayer } from './InternalBitmovinYospacePlayer';
import { ArrayUtils } from 'bitmovin-player-ui/dist/js/framework/arrayutils';
import type { PlayerAdvertisingAPI } from 'bitmovin-player/modules/bitmovinplayer-advertising-core';
import type { PlayerVRAPI } from 'bitmovin-player/modules/bitmovinplayer-vr';
import type { PlayerSubtitlesAPI } from 'bitmovin-player/modules/bitmovinplayer-subtitles';
// Only the package root exports the SGAI and SSAI types
import type { PlayerSgaiAPI, PlayerSsaiAPI } from 'bitmovin-player';
import {
  BitmovinYospacePlayerAPI,
  BitmovinYospacePlayerExports,
  BitmovinYospacePlayerPolicy,
  YospaceAssetType,
  YospaceConfiguration,
  YospaceErrorCode,
  YospacePlayerEvent,
  YospacePlayerEventCallback,
  YospacePlayerType,
  YospacePolicyErrorCode,
  YospaceSourceConfig,
  AdImmunityConfig,
} from './BitmovinYospacePlayerAPI';
import { Logger } from './Logger';
import { BitmovinYospaceHelper } from './BitmovinYospaceHelper';
import stringify from 'fast-safe-stringify';

export class BitmovinYospacePlayer implements BitmovinYospacePlayerAPI {
  private player: BitmovinYospacePlayerAPI; // Is initialized in the constructor via createPlayer()
  private bitmovinYospacePlayer: BitmovinYospacePlayerAPI; // Is initialized in the constructor via createPlayer()
  private bitmovinPlayer: PlayerAPI; // Is initialized in the constructor via createPlayer()
  private currentPlayerType: YospacePlayerType = YospacePlayerType.BitmovinYospace;

  private BitmovinPlayerStaticApi: StaticPlayerAPI;
  private containerElement: HTMLElement;
  private config: PlayerConfig;
  private yospaceConfig: YospaceConfiguration;
  // Collect all eventHandlers to reattach them to the current used player
  private eventHandlers: { [eventType: string]: YospacePlayerEventCallback[] | PlayerEventCallback<PlayerEvent>[] } = {};

  constructor(
    BitmovinPlayerStaticApi: StaticPlayerAPI,
    containerElement: HTMLElement,
    config: PlayerConfig,
    yospaceConfig: YospaceConfiguration = {},
  ) {
    this.BitmovinPlayerStaticApi = BitmovinPlayerStaticApi;
    this.containerElement = containerElement;
    this.config = config;
    this.yospaceConfig = yospaceConfig;

    if (yospaceConfig.debug) {
      Logger.enable();
    }

    // Clear advertising config
    if (config.advertising) {
      Logger.warn(
        'Client side advertising config is not supported. If you are using the BitmovinPlayer as' +
          'fallback please use player.ads.schedule',
      );
    }
    // add advertising again to load ads module
    config.advertising = {};

    if (config.ui === undefined || config.ui) {
      Logger.warn('Please setup the UI after initializing the yospace player');
      config.ui = false;
    }

    this.updateConfig();

    Logger.log('[BitmovinYospacePlayer] creating BitmovinPlayer with configuration ' + stringify(this.config));

    this.bitmovinPlayer = new this.BitmovinPlayerStaticApi(this.containerElement, this.config);

    this.bitmovinYospacePlayer = new InternalBitmovinYospacePlayer(
      this.containerElement,
      this.bitmovinPlayer,
      this.yospaceConfig,
    ) as unknown as BitmovinYospacePlayerAPI; // TODO check if we can fix the BYS Player to avoid the unknown cast

    this.player = this.bitmovinYospacePlayer;

    if (yospaceConfig.useTizen && !this.BitmovinPlayerStaticApi.getModules().includes(this.player.exports.ModuleName.Tizen)) {
      Logger.warn('[BitmovinYospacePlayer] Built for Tizen usage but no BitmovinPlayer Tizen module found.');
    }
    if (yospaceConfig.useWebos && !this.BitmovinPlayerStaticApi.getModules().includes(this.player.exports.ModuleName.Webos)) {
      Logger.warn('[BitmovinYospacePlayer] Built for WebOS usage but no BitmovinPlayer WebOS module found.');
    }
  }

  private updateConfig(): void {
    if (BitmovinYospaceHelper.isSafari() || BitmovinYospaceHelper.isSafariIOS()) {
      if (!this.config.location) {
        this.config.location = {};
      }

      if (!this.config.tweaks) {
        this.config.tweaks = {};
      }

      if (!this.yospaceConfig.disableServiceWorker) {
        if (!this.config.location.serviceworker) {
          this.config.location.serviceworker = './sw.js';
          Logger.log('[BitmovinYospacePlayer] Setting servierworker location to `./sw.js`');
        }

        if (!this.config.tweaks.native_hls_parsing) {
          this.config.tweaks.native_hls_parsing = true;
          Logger.log('[BitmovinYospacePlayer] Setting config.tweaks.native_hls_parsing = true');
        }
      }

      Logger.log('[BitmovinYospacePlayer] Loading the ServiceWorkerModule');
    }
  }

  load(source: SourceConfig | YospaceSourceConfig, forceTechnology?: string, disableSeeking?: boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const isAssetTypePresent = (): boolean => (source as YospaceSourceConfig).assetType !== undefined;

      const switchPlayer = (toType: YospacePlayerType) => {
        this.player
          .unload()
          .then(() => {
            const oldPlayer: BitmovinYospacePlayerAPI = this.player;
            if (toType === YospacePlayerType.Bitmovin) {
              this.player = this.bitmovinPlayer as BitmovinYospacePlayerAPI;
            } else {
              this.player = this.bitmovinYospacePlayer;
            }

            this.currentPlayerType = toType;

            for (const eventType of Object.keys(this.eventHandlers)) {
              for (const eventCallback of this.eventHandlers[eventType]) {
                oldPlayer.off(eventType as YospacePlayerEvent, eventCallback as YospacePlayerEventCallback);
                this.player.on(eventType as YospacePlayerEvent, eventCallback as YospacePlayerEventCallback);
              }
            }

            Logger.log('BitmovinYospacePlayer loading source after switching players- ' + stringify(source));

            this.player.load(source, forceTechnology, disableSeeking).then(resolve).catch(reject);
          })
          .catch(reject);
      };

      // Only switch player when necessary
      if (!isAssetTypePresent() && this.currentPlayerType === YospacePlayerType.BitmovinYospace) {
        switchPlayer(YospacePlayerType.Bitmovin);
      } else if (isAssetTypePresent() && this.currentPlayerType === YospacePlayerType.Bitmovin) {
        switchPlayer(YospacePlayerType.BitmovinYospace);
      } else {
        Logger.log('BitmovinYospacePlayer loading source - ' + stringify(source));
        // Else load the source in the current player
        this.player.load(source, forceTechnology, disableSeeking).then(resolve).catch(reject);
      }
    });
  }

  on<T extends PlayerEvent>(eventType: T, callback: PlayerEventCallback<T>): void;
  on(eventType: YospacePlayerEvent, callback: YospacePlayerEventCallback): void;
  on<T extends PlayerEvent>(eventType: T | YospacePlayerEvent, callback: YospacePlayerEventCallback | PlayerEventCallback<T>): void {
    if (!this.eventHandlers[eventType]) {
      this.eventHandlers[eventType] = [];
    }

    // Ensure the callback is compatible with both PlayerEventCallback and YospacePlayerEventCallback
    if (typeof callback === 'function') {
      if (eventType in YospacePlayerEvent) {
        this.player.on(eventType as YospacePlayerEvent, callback as YospacePlayerEventCallback);
      } else {
        this.player.on(eventType as T, callback as PlayerEventCallback<T>);
      }
      this.eventHandlers[eventType].push(callback as YospacePlayerEventCallback);
    }
  }

  off<T extends PlayerEvent>(eventType: T, callback: PlayerEventCallback<T>): void;
  off(eventType: YospacePlayerEvent, callback: YospacePlayerEventCallback): void;
  off<T extends PlayerEvent>(eventType: T | YospacePlayerEvent, callback: YospacePlayerEventCallback | PlayerEventCallback<T>): void {
    // Pass-through: the wrapped player handles both event types
    this.player.off(eventType as T, callback as PlayerEventCallback<T>);
    if (this.eventHandlers[eventType]) {
      ArrayUtils.remove(this.eventHandlers[eventType], callback);
    }
  }

  // Since this is not in the PlayerAPI it will be gone when using the BitmovinPlayer so we need a custom implementation
  // here to ensure the feature during the live time of the BitmovinYospacePlayer
  setPolicy(policy: BitmovinYospacePlayerPolicy): void {
    if (this.getCurrentPlayerType() === YospacePlayerType.Bitmovin) {
      Logger.log(
        '[BitmovinYospacePlayer] Policy does not apply for Bitmovin Player but is saved for further ' + 'BitmovinYospace Player usage',
      );
    }

    this.bitmovinYospacePlayer.setPolicy(policy);
  }

  getCurrentPlayerType(): YospacePlayerType {
    return this.currentPlayerType;
  }

  forceSeek(time: number, issuer?: string): boolean {
    return this.player.forceSeek(time, issuer);
  }

  destroy(): Promise<void> {
    (this.BitmovinPlayerStaticApi as unknown) = null;
    (this.containerElement as unknown) = null;
    (this.config as unknown) = null;
    (this.yospaceConfig as unknown) = null;

    return this.player.destroy();
  }

  // Default methods propagated to this.player
  get ads(): PlayerAdvertisingAPI {
    return this.player.ads;
  }

  get sgai(): PlayerSgaiAPI | null {
    return this.player.sgai;
  }

  get ssai(): PlayerSsaiAPI | null {
    return this.player.ssai;
  }

  get buffer(): PlayerBufferAPI {
    return this.player.buffer;
  }

  get exports(): BitmovinYospacePlayerExports {
    return {
      ...this.player.exports,
      YospacePolicyErrorCode: YospacePolicyErrorCode,
      YospacePlayerType: YospacePlayerType,
      YospaceErrorCode: YospaceErrorCode,
      YospaceAssetType: YospaceAssetType,
      YospacePlayerEvent: YospacePlayerEvent,
    };
  }

  get lowlatency(): LowLatencyAPI {
    return this.player.lowlatency;
  }

  get subtitles(): PlayerSubtitlesAPI {
    return this.player.subtitles;
  }

  get version(): string {
    return this.player.version;
  }

  get vr(): PlayerVRAPI {
    return this.player.vr;
  }

  get manifest(): PlayerManifestAPI {
    return this.player.manifest;
  }

  addMetadata(metadataType: MetadataType.CAST, metadata: unknown): boolean {
    return this.player.addMetadata(metadataType, metadata);
  }

  castStop(): void {
    return this.player.castStop();
  }

  castVideo(): void {
    return this.player.castVideo();
  }

  clearQueryParameters(): void {
    return this.player.clearQueryParameters();
  }

  getAudio(): AudioTrack | null {
    return this.player.getAudio();
  }

  getAudioBufferLength(): number | null {
    return this.player.getAudioBufferLength();
  }

  getAudioQuality(): AudioQuality {
    return this.player.getAudioQuality();
  }

  getAvailableAudio(): AudioTrack[] {
    return this.player.getAvailableAudio();
  }

  getAvailableAudioQualities(): AudioQuality[] {
    return this.player.getAvailableAudioQualities();
  }

  getAvailableSegments(): SegmentMap {
    return this.player.getAvailableSegments();
  }

  getAvailableVideoQualities(): VideoQuality[] {
    return this.player.getAvailableVideoQualities();
  }

  getBufferedRanges(): TimeRange[] {
    return this.player.getBufferedRanges();
  }

  getConfig(mergedConfig?: boolean): PlayerConfig {
    return this.player.getConfig(mergedConfig);
  }

  getContainer(): HTMLElement {
    return this.player.getContainer();
  }

  getCurrentTime(mode?: TimeMode): number {
    return this.player.getCurrentTime(mode);
  }

  getDownloadedAudioData(): DownloadedAudioData {
    return this.player.getDownloadedAudioData();
  }

  getDownloadedVideoData(): DownloadedVideoData {
    return this.player.getDownloadedVideoData();
  }

  getDroppedVideoFrames(): number {
    return this.player.getDroppedVideoFrames();
  }

  getDuration(mode?: TimeMode): number {
    return this.player.getDuration(mode);
  }

  get adaptation(): AdaptationAPI {
    return this.player.adaptation;
  }

  getManifest(): string | null {
    return this.player.getManifest();
  }

  getMaxTimeShift(): number {
    return this.player.getMaxTimeShift();
  }

  getPlaybackAudioData(): AudioQuality {
    return this.player.getPlaybackAudioData();
  }

  getPlaybackSpeed(): number {
    return this.player.getPlaybackSpeed();
  }

  getPlaybackVideoData(): VideoQuality {
    return this.player.getPlaybackVideoData();
  }

  getPlayerType(): PlayerType {
    return this.player.getPlayerType();
  }

  getSeekableRange(): TimeRange {
    return this.player.getSeekableRange();
  }

  getSnapshot(type?: string, quality?: number): Snapshot | undefined {
    return this.player.getSnapshot(type, quality);
  }

  getSource(): SourceConfig | null {
    return this.player.getSource();
  }

  getStreamType(): StreamType {
    return this.player.getStreamType();
  }

  getSupportedDRM(): Promise<string[]> {
    return this.player.getSupportedDRM();
  }

  getSupportedTech(mode?: SupportedTechnologyMode): Technology[] {
    return this.player.getSupportedTech(mode);
  }

  getThumbnail(time: number): Thumbnail | null {
    return this.player.getThumbnail(time);
  }

  getTimeShift(): number {
    return this.player.getTimeShift();
  }

  getTotalStalledTime(): number {
    return this.player.getTotalStalledTime();
  }

  getVideoBufferLength(): number | null {
    return this.player.getVideoBufferLength();
  }

  getVideoElement(): HTMLVideoElement {
    return this.player.getVideoElement();
  }

  getVideoQuality(): VideoQuality {
    return this.player.getVideoQuality();
  }

  getViewMode(): ViewMode {
    return this.player.getViewMode();
  }

  getVolume(): number {
    return this.player.getVolume();
  }

  hasEnded(): boolean {
    return this.player.hasEnded();
  }

  isAirplayActive(): boolean {
    return this.player.isAirplayActive();
  }

  isAirplayAvailable(): boolean {
    return this.player.isAirplayAvailable();
  }

  isCastAvailable(): boolean {
    return this.player.isCastAvailable();
  }

  isCasting(): boolean {
    return this.player.isCasting();
  }

  isDRMSupported(drmSystem: string): Promise<string> {
    return this.player.isDRMSupported(drmSystem);
  }

  isLive(): boolean {
    return this.player.isLive();
  }

  isMuted(): boolean {
    return this.player.isMuted();
  }

  isPaused(): boolean {
    return this.player.isPaused();
  }

  isPlaying(): boolean {
    return this.player.isPlaying();
  }

  isStalled(): boolean {
    return this.player.isStalled();
  }

  isViewModeAvailable(viewMode: ViewMode): boolean {
    return this.player.isViewModeAvailable(viewMode);
  }

  mute(issuer?: string): void {
    return this.player.mute(issuer);
  }

  pause(issuer?: string): void {
    return this.player.pause(issuer);
  }

  play(issuer?: string): Promise<void> {
    return this.player.play(issuer);
  }

  preload(): void {
    return this.player.preload();
  }

  seek(time: number, issuer?: string): boolean {
    return this.player.seek(time, issuer);
  }

  setAudio(trackID: string): void {
    return this.player.setAudio(trackID);
  }

  setAudioQuality(audioQualityID: string): void {
    return this.player.setAudioQuality(audioQualityID);
  }

  setAuthentication(customData: unknown): void {
    return this.player.setAuthentication(customData);
  }

  setLogLevel(level: LogLevel): void {
    return this.player.setLogLevel(level);
  }

  setPlaybackSpeed(speed: number): void {
    return this.player.setPlaybackSpeed(speed);
  }

  setPosterImage(url: string, keepPersistent: boolean): void {
    return this.player.setPosterImage(url, keepPersistent);
  }

  setQueryParameters(queryParameters: QueryParameters): void {
    return this.player.setQueryParameters(queryParameters);
  }

  setVideoElement(videoElement: HTMLElement): void {
    return this.player.setVideoElement(videoElement);
  }

  setVideoQuality(videoQualityID: string): void {
    return this.player.setVideoQuality(videoQualityID);
  }

  setViewMode(viewMode: ViewMode, options?: ViewModeOptions): void {
    return this.player.setViewMode(viewMode, options);
  }

  setVolume(volume: number, issuer?: string): void {
    return this.player.setVolume(volume, issuer);
  }

  showAirplayTargetPicker(): void {
    return this.player.showAirplayTargetPicker();
  }

  timeShift(offset: number, issuer?: string): void {
    return this.player.timeShift(offset, issuer);
  }

  unload(): Promise<void> {
    return this.player.unload();
  }

  unmute(issuer?: string): void {
    return this.player.unmute(issuer);
  }

  setAspectRatio(aspectratio: string | number): void {
    return this.player.setAspectRatio(aspectratio);
  }

  getAspectRatio(): number {
    return this.player.getAspectRatio();
  }

  getAdImmunityConfig() {
    return this.player.getAdImmunityConfig();
  }

  isAdImmunityActive() {
    return this.player.isAdImmunityActive();
  }

  startAdImmunity() {
    this.player.startAdImmunity();
  }

  endAdImmunity() {
    this.player.endAdImmunity();
  }

  setAdImmunityConfig(options: AdImmunityConfig) {
    this.player.setAdImmunityConfig(options);
  }

  get drm(): DrmAPI {
    return this.player.drm;
  }

  // The analytics module is attached to the Bitmovin Player in both player modes
  get analytics() {
    return this.bitmovinPlayer.analytics;
  }
}
