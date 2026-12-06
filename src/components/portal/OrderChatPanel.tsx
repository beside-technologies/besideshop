import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  Loader2,
  MessageSquare,
  Paperclip,
  Play,
  RotateCcw,
  Send,
  Video,
  X,
} from 'lucide-react';
import { Button } from '../ui/Button.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { getSupabaseClient } from '../../lib/supabase.ts';
import {
  CHAT_FILE_ACCEPT,
  getSignedDownloadUrl,
  isSpreadsheetAttachment,
  isVideoAttachment,
  uploadPrivateAsset,
  validateClientFile,
} from '../../lib/storage.ts';
import { formatFileSize } from '../../lib/requestValidation.ts';
import { chatMessageSchema } from '../../lib/fulfilmentValidation.ts';
import type { AttachmentRow, MessageRow } from '../../lib/database.types.ts';

interface OrderChatPanelProps {
  orderId?: string | null;
  requestId?: string | null;
  threadReference: string;
  ownerUserId?: string;
  organizationId?: string | null;
  isStaffView?: boolean;
  canSend?: boolean;
  heading?: string;
  compact?: boolean;
}

interface PendingMessageItem {
  localId: string;
  body: string;
  file: File | null;
  createdAt: string;
  status: 'sending' | 'failed';
  errorMessage?: string;
}

function formatMessageTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const OrderChatPanel: React.FC<OrderChatPanelProps> = ({
  orderId = null,
  requestId = null,
  threadReference,
  ownerUserId,
  organizationId = null,
  isStaffView = false,
  canSend = true,
  heading,
  compact = false,
}) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const threadKind = orderId ? 'order' : 'request';
  const threadId = orderId || requestId || '';
  const queryKey = ['thread-messages', threadKind, threadId];

  const [draftBody, setDraftBody] = useState('');
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [inputError, setInputError] = useState<string | null>(null);
  const [pendingItems, setPendingItems] = useState<PendingMessageItem[]>([]);
  const [busyAttachmentId, setBusyAttachmentId] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [videoUrlById, setVideoUrlById] = useState<Record<string, string>>({});

  const threadQuery = useQuery({
    queryKey,
    enabled: Boolean(threadId && user?.id),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase connection is not configured.');

      const filterCol = orderId ? 'order_id' : 'request_id';
      const [{ data: msgRows, error: msgErr }, { data: attRows, error: attErr }] =
        await Promise.all([
          supabase
            .from('messages')
            .select('*')
            .eq(filterCol, threadId)
            .order('created_at', { ascending: true })
            .limit(200),
          supabase
            .from('attachments')
            .select('*')
            .eq(filterCol, threadId)
            .not('message_id', 'is', null)
            .order('created_at', { ascending: true })
            .limit(200),
        ]);

      if (msgErr) throw new Error(msgErr.message);
      if (attErr) throw new Error(attErr.message);

      const attachmentsByMsg = new Map<string, AttachmentRow[]>();
      for (const att of (attRows as AttachmentRow[]) ?? []) {
        if (!att.message_id) continue;
        const list = attachmentsByMsg.get(att.message_id) ?? [];
        list.push(att);
        attachmentsByMsg.set(att.message_id, list);
      }

      return {
        messages: (msgRows as MessageRow[]) ?? [],
        attachmentsByMsg,
      };
    },
  });

  // Subscribe to Supabase Realtime updates for this specific order/request thread
  useEffect(() => {
    if (!threadId || !user?.id) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const filterCol = orderId ? 'order_id' : 'request_id';
    const channelName = `chat-${threadKind}-${threadId}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `${filterCol}=eq.${threadId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'attachments',
          filter: `${filterCol}=eq.${threadId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [threadId, threadKind, orderId, user?.id, queryClient]);

  const messages = threadQuery.data?.messages ?? [];
  const attachmentsByMsg = threadQuery.data?.attachmentsByMsg ?? new Map<string, AttachmentRow[]>();

  useEffect(() => {
    if (messages.length > 0 || pendingItems.length > 0) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, pendingItems.length]);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    setInputError(null);
    try {
      validateClientFile(file, 'chat_attachment');
      setStagedFile(file);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Unsupported chat attachment.');
    }
  };

  const deliverMessage = async (item: PendingMessageItem) => {
    const supabase = getSupabaseClient();
    if (!supabase || !user?.id || !threadId) {
      setPendingItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId
            ? { ...p, status: 'failed', errorMessage: 'Backend connection is not ready.' }
            : p
        )
      );
      return;
    }

    setPendingItems((prev) =>
      prev.map((p) =>
        p.localId === item.localId ? { ...p, status: 'sending', errorMessage: undefined } : p
      )
    );

    try {
      // If a file is attached, upload to private Cloudinary storage first so we never orphan empty messages on upload errors
      let uploaded: Awaited<ReturnType<typeof uploadPrivateAsset>> | null = null;
      if (item.file) {
        setUploadPercent(8);
        uploaded = await uploadPrivateAsset({
          file: item.file,
          purpose: 'chat_attachment',
          recordId: threadId,
          onProgress: (pct) => setUploadPercent(pct),
        });
      }

      const { data: insertedMsg, error: msgErr } = await supabase
        .from('messages')
        .insert({
          order_id: orderId || null,
          request_id: requestId || null,
          sender_user_id: user.id,
          sender_is_staff: isStaffView,
          body: item.body,
        })
        .select('id')
        .single();

      if (msgErr || !insertedMsg) {
        throw new Error(msgErr?.message || 'Unable to send message.');
      }

      if (uploaded) {
        const { error: attErr } = await supabase.from('attachments').insert({
          owner_user_id: isStaffView ? ownerUserId || user.id : user.id,
          organization_id: organizationId,
          order_id: orderId || null,
          request_id: requestId || null,
          message_id: insertedMsg.id,
          purpose: 'chat',
          storage_provider: uploaded.storageProvider,
          cloudinary_public_id: uploaded.cloudinaryPublicId,
          cloudinary_resource_type: uploaded.cloudinaryResourceType,
          cloudinary_delivery_type: uploaded.cloudinaryDeliveryType,
          original_filename: uploaded.originalFilename,
          mime_type: uploaded.mimeType,
          byte_size: uploaded.byteSize,
          uploaded_by: user.id,
        });

        if (attErr) {
          throw new Error(`Message sent, but attachment could not be linked: ${attErr.message}`);
        }
      }

      setPendingItems((prev) => prev.filter((p) => p.localId !== item.localId));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ['customer-messages-inbox'] }),
      ]);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Message failed to send.';
      setPendingItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId ? { ...p, status: 'failed', errorMessage: errText } : p
        )
      );
    } finally {
      setUploadPercent(0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInputError(null);

    if (!canSend || !user?.id || !threadId) return;

    const effectiveBody =
      draftBody.trim().length > 0
        ? draftBody.trim()
        : stagedFile
          ? `Attached file: ${stagedFile.name}`
          : '';

    const parsed = chatMessageSchema.safeParse({ body: effectiveBody });
    if (!parsed.success) {
      setInputError(parsed.error.issues[0]?.message ?? 'Enter a message to send.');
      return;
    }

    const newItem: PendingMessageItem = {
      localId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      body: parsed.data.body,
      file: stagedFile,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };

    setDraftBody('');
    setStagedFile(null);
    setPendingItems((prev) => [...prev, newItem]);
    await deliverMessage(newItem);
  };

  const handleOpenAttachment = async (att: AttachmentRow, asAttachment: boolean) => {
    setAttachmentError(null);
    setBusyAttachmentId(att.id);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'attachments',
        recordId: att.id,
        asAttachment,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setAttachmentError(
        err instanceof Error ? err.message : 'Unable to generate temporary download link.'
      );
    } finally {
      setBusyAttachmentId(null);
    }
  };

  const handleToggleInlineVideo = async (att: AttachmentRow) => {
    if (videoUrlById[att.id]) {
      setVideoUrlById((prev) => {
        const next = { ...prev };
        delete next[att.id];
        return next;
      });
      return;
    }

    setAttachmentError(null);
    setBusyAttachmentId(att.id);
    try {
      const { url } = await getSignedDownloadUrl({
        table: 'attachments',
        recordId: att.id,
        asAttachment: false,
      });
      setVideoUrlById((prev) => ({ ...prev, [att.id]: url }));
    } catch (err) {
      setAttachmentError(
        err instanceof Error ? err.message : 'Unable to load temporary video stream.'
      );
    } finally {
      setBusyAttachmentId(null);
    }
  };

  const isSendingAny = pendingItems.some((p) => p.status === 'sending');

  return (
    <div className="bg-surface rounded-xl border border-line flex flex-col overflow-hidden">
      <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-accent" />
          <h2 className="text-base font-bold text-ink">
            {heading || `Messages (${threadReference})`}
          </h2>
        </div>
        <span className="text-[11px] font-mono text-ink-muted">{threadReference}</span>
      </div>

      {/* Thread History */}
      <div
        className={`p-4 sm:p-5 space-y-3 overflow-y-auto bg-surface-soft/50 ${
          compact ? 'max-h-[340px]' : 'max-h-[440px]'
        }`}
      >
        {threadQuery.isLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading conversation...</span>
          </div>
        ) : threadQuery.isError ? (
          <div role="alert" className="status-danger rounded-xl border px-4 py-3 text-xs space-y-2">
            <div>
              {threadQuery.error instanceof Error
                ? threadQuery.error.message
                : 'Unable to load messages.'}
            </div>
            <button
              type="button"
              onClick={() => void threadQuery.refetch()}
              className="font-bold underline"
            >
              Try again
            </button>
          </div>
        ) : messages.length === 0 && pendingItems.length === 0 ? (
          <div className="py-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-ink">No messages on {threadReference} yet</p>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              {isStaffView
                ? 'Send a direct update or attach a photo or PDF for the customer. Your reply triggers an instant portal notification.'
                : 'Ask a question about specs, timing, or delivery here. Your conversation stays attached to this record.'}
            </p>
          </div>
        ) : (
          <>
            {messages.map((msg) => {
              const isMine = isStaffView ? msg.sender_is_staff : !msg.sender_is_staff;
              const senderLabel = msg.sender_is_staff
                ? msg.sender_user_id === user?.id && isStaffView
                  ? 'You (BesideShop team)'
                  : 'BesideShop team'
                : msg.sender_user_id === user?.id && !isStaffView
                  ? 'You'
                  : 'Customer';
              const msgAttachments = attachmentsByMsg.get(msg.id) ?? [];

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-xl px-4 py-3 border space-y-2 ${
                      isMine
                        ? 'bg-brand text-brand-ink border-brand'
                        : 'bg-surface text-ink border-line'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-4 text-[11px] font-semibold ${
                        isMine ? 'text-brand-ink/80' : 'text-ink-muted'
                      }`}
                    >
                      <span>{senderLabel}</span>
                      <span>{formatMessageTime(msg.created_at)}</span>
                    </div>

                    <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed break-words">
                      {msg.body}
                    </p>

                    {msgAttachments.length > 0 && (
                      <div className="pt-1 space-y-2">
                        {msgAttachments.map((att) => {
                          const isBusy = busyAttachmentId === att.id;
                          const isSheet = isSpreadsheetAttachment(att.original_filename, att.mime_type);
                          const isVideo =
                            att.cloudinary_resource_type === 'video' ||
                            isVideoAttachment(att.original_filename, att.mime_type);
                          const inlineVideoUrl = videoUrlById[att.id];

                          return (
                            <div
                              key={att.id}
                              className={`rounded-lg px-2.5 py-2 text-[11px] border space-y-2 ${
                                isMine
                                  ? 'bg-surface/15 border-brand-ink/25 text-brand-ink'
                                  : 'bg-surface-soft border-line text-ink'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                  {isVideo && <Video className="w-3.5 h-3.5 flex-shrink-0" />}
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold truncate" title={att.original_filename}>
                                      {att.original_filename}
                                    </div>
                                    <div className="opacity-80">
                                      {formatFileSize(att.byte_size)}
                                      {isSheet ? ' | Spreadsheet' : isVideo ? ' | Video' : ''}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {isVideo ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleToggleInlineVideo(att)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-current/25 font-semibold hover:opacity-90"
                                    >
                                      {isBusy ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Play className="w-3 h-3" />
                                      )}
                                      <span>{inlineVideoUrl ? 'Hide' : 'Play'}</span>
                                    </button>
                                  ) : (
                                    !isSheet && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleOpenAttachment(att, false)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-current/25 font-semibold hover:opacity-90"
                                      >
                                        {isBusy ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <ExternalLink className="w-3 h-3" />
                                        )}
                                        <span>View</span>
                                      </button>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleOpenAttachment(att, true)}
                                    aria-label={`Download ${att.original_filename}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-current/25 font-semibold hover:opacity-90"
                                  >
                                    {isBusy && isSheet ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Download className="w-3 h-3" />
                                    )}
                                    {isSheet && <span>Download</span>}
                                  </button>
                                </div>
                              </div>

                              {inlineVideoUrl && (
                                <video
                                  controls
                                  playsInline
                                  preload="metadata"
                                  src={inlineVideoUrl}
                                  className="w-full max-h-64 rounded-lg bg-[#0B0B10]"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {isMine && (
                      <div className="flex items-center justify-end gap-1 text-[10px] text-brand-ink/75">
                        <Check className="w-3 h-3" />
                        <span>Sent</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Optimistic sending / failed queue */}
            {pendingItems.map((item) => (
              <div key={item.localId} className="flex flex-col items-end">
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-xl px-4 py-3 border space-y-2 ${
                    item.status === 'failed'
                      ? 'status-danger'
                      : 'bg-brand/80 text-brand-ink border-brand'
                  }`}
                >
                  <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed break-words">
                    {item.body}
                  </p>
                  {item.file && (
                    <div className="text-[11px] opacity-90">
                      Attachment: {item.file.name} ({formatFileSize(item.file.size)})
                    </div>
                  )}

                  {item.status === 'sending' ? (
                    <div className="flex items-center justify-end gap-1.5 text-[11px]">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>
                        {uploadPercent > 0 && uploadPercent < 100
                          ? `Uploading file (${uploadPercent}%)...`
                          : 'Sending...'}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{item.errorMessage || 'Failed to send'}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void deliverMessage(item)}
                          className="inline-flex items-center gap-1 font-bold underline"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingItems((prev) => prev.filter((p) => p.localId !== item.localId))
                          }
                          className="underline opacity-80 hover:opacity-100"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
        <div ref={scrollEndRef} />
      </div>

      {attachmentError && (
        <div role="alert" className="mx-4 sm:mx-5 mt-3 status-danger rounded-xl border px-3.5 py-2 text-xs">
          {attachmentError}
        </div>
      )}

      {/* Composer */}
      {canSend ? (
        <form onSubmit={handleSubmit} className="p-4 border-t border-line bg-surface space-y-2.5" noValidate>
          {stagedFile && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-soft border border-line text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {isVideoAttachment(stagedFile.name, stagedFile.type) ? (
                  <Video className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                )}
                <span className="font-semibold text-ink truncate">{stagedFile.name}</span>
                <span className="text-ink-muted flex-shrink-0">
                  ({formatFileSize(stagedFile.size)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStagedFile(null)}
                aria-label="Remove staged attachment"
                className="p-1 rounded text-ink-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {inputError && (
            <div role="alert" className="status-danger rounded-xl border px-3.5 py-2 text-xs">
              {inputError}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={CHAT_FILE_ACCEPT}
              onChange={handleSelectFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSendingAny}
              aria-label="Attach photo, video, PDF, or Excel/CSV spreadsheet"
              title="Attach private photo, PDF, Excel/CSV (max 10 MB) or MP4/MOV/WEBM video (max 50 MB)"
              className="h-[44px] w-[44px] flex-shrink-0 flex items-center justify-center rounded-xl border border-line-strong bg-surface-soft text-ink hover:bg-surface-subtle transition-colors"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              rows={2}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit(e);
                }
              }}
              placeholder={
                isStaffView
                  ? `Reply to customer on ${threadReference}...`
                  : `Message BesideShop about ${threadReference}...`
              }
              className="flex-1 min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-line-strong bg-bg text-ink placeholder:text-ink-muted/70 resize-none"
            />

            <Button
              type="submit"
              variant="primary"
              disabled={isSendingAny || (!draftBody.trim() && !stagedFile)}
              className="h-[44px] px-4 flex-shrink-0"
            >
              {isSendingAny ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Send</span>
            </Button>
          </div>
          <p className="text-[11px] text-ink-muted">
            Press Enter to send, Shift+Enter for a new line. Private signed files: photos, PDF, Excel/CSV (up to 10 MB) and MP4, MOV, or WEBM videos (up to 50 MB).
          </p>
        </form>
      ) : (
        <div className="p-4 border-t border-line bg-surface-soft text-xs text-ink-muted">
          Your role has read-only access to this conversation thread.
        </div>
      )}
    </div>
  );
};
