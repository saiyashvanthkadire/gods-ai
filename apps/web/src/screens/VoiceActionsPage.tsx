import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  MessageSquareShare,
  Mic,
  MicOff,
  Plus,
  Send,
  Smartphone,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Badge, Button, Card, PageHeader, SectionTitle } from '../components/ui';
import { useAmmaStore } from '../state/store';
import {
  hasNativeContactsPermission,
  listNativeApps,
  nativeUsageBridge,
  openNativeApp,
  requestNativeContactsPermission,
  type NativeAppEntry,
  type NativeContactMatch,
} from '../services/androidUsage';
import {
  executeVoiceCommand,
  importPhoneContactsToStore,
  importVcfTextToStore,
  launchMessageToContact,
  openWhatsAppContactPicker,
  pickSingleContactFromDevice,
  type VoiceCommandResult,
} from '../services/voiceCommands';
import {
  speakVoiceReply,
  startSpeechCapture,
  stopSpeechCapture,
  stopVoiceReply,
  subscribeNativeSpeech,
  type BrowserRecognition,
} from '../services/voiceInput';

const SAMPLE_COMMANDS = [
  'Open WhatsApp',
  'Open YouTube',
  'Open Messages and send hello to Mom',
  'Send I reached safely to Mom on WhatsApp',
];

export function VoiceActionsPage() {
  const profile = useAmmaStore((s) => s.profile);
  const voiceContacts = useAmmaStore((s) => s.voiceContacts);
  const defaultCountryCode = useAmmaStore((s) => s.defaultCountryCode);
  const addVoiceContact = useAmmaStore((s) => s.addVoiceContact);
  const removeVoiceContact = useAmmaStore((s) => s.removeVoiceContact);
  const setDefaultCountryCode = useAmmaStore((s) => s.setDefaultCountryCode);

  const isNativeAndroid = Boolean(nativeUsageBridge()?.openAppByName);
  const [listening, setListening] = useState(false);
  const [commandText, setCommandText] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [result, setResult] = useState<VoiceCommandResult | null>(null);
  const [voiceFeedback, setVoiceFeedback] = useState(
    () => localStorage.getItem('amma-voice-actions-tts') !== 'false',
  );
  const [contactsGranted, setContactsGranted] = useState<boolean | null>(() => hasNativeContactsPermission());
  const [installedApps, setInstalledApps] = useState<NativeAppEntry[]>(() => listNativeApps());
  const [appFilter, setAppFilter] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactError, setContactError] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerContacts, setPickerContacts] = useState<NativeContactMatch[]>([]);
  const [contactSearch, setContactSearch] = useState('');

  const recognitionRef = useRef<BrowserRecognition | null>(null);
  const pendingCommandRef = useRef<string>('');

  const runCommand = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) return;
      setLastTranscript(cleaned);
      setCommandText('');
      setQuickPhone('');
      setPickerOpen(false);
      setContactSearch('');
      const outcome = await executeVoiceCommand(cleaned);
      if (outcome.status === 'needs_contacts_permission') {
        pendingCommandRef.current = cleaned;
        if (isNativeAndroid) requestNativeContactsPermission();
      } else {
        pendingCommandRef.current = '';
      }
      setResult(outcome);
      if (voiceFeedback && outcome.spokenReply) {
        speakVoiceReply(outcome.spokenReply, profile.language);
      }
    },
    [isNativeAndroid, profile.language, voiceFeedback],
  );

  useEffect(() => {
    return subscribeNativeSpeech(
      (transcript) => {
        setListening(false);
        void runCommand(transcript);
      },
      (message) => {
        setListening(false);
        setResult({
          status: 'error',
          command: null,
          spokenReply: message,
          detail: message,
        });
      },
    );
  }, [runCommand]);

  useEffect(() => {
    const onContactsPerm = (event: Event) => {
      const granted = Boolean((event as CustomEvent<{ granted?: boolean }>).detail?.granted);
      setContactsGranted(granted);
      if (granted && pendingCommandRef.current) {
        const retryText = pendingCommandRef.current;
        pendingCommandRef.current = '';
        void runCommand(retryText);
      }
    };
    const onResume = () => {
      setContactsGranted(hasNativeContactsPermission());
      setInstalledApps(listNativeApps());
    };
    window.addEventListener('amma-contacts-permission', onContactsPerm);
    window.addEventListener('amma-native-resume', onResume);
    return () => {
      window.removeEventListener('amma-contacts-permission', onContactsPerm);
      window.removeEventListener('amma-native-resume', onResume);
    };
  }, [runCommand]);

  useEffect(
    () => () => {
      stopSpeechCapture(recognitionRef.current);
      stopVoiceReply();
    },
    [],
  );

  const startVoice = () => {
    stopVoiceReply();
    setListening(true);
    recognitionRef.current = startSpeechCapture({
      language: profile.language,
      onTranscript: (transcript) => {
        void runCommand(transcript);
      },
      onError: (message) => {
        setResult({
          status: 'error',
          command: null,
          spokenReply: message,
          detail: message,
        });
      },
      onEnd: () => setListening(false),
    });
  };

  const stopVoice = () => {
    stopSpeechCapture(recognitionRef.current);
    setListening(false);
  };

  const toggleVoiceFeedback = (enabled: boolean) => {
    setVoiceFeedback(enabled);
    localStorage.setItem('amma-voice-actions-tts', String(enabled));
    if (!enabled) stopVoiceReply();
  };

  const handlePickCandidate = (candidate: NativeContactMatch) => {
    if (!result?.command || result.command.type !== 'send_message') return;
    const outcome = launchMessageToContact(candidate, result.command.message, result.command.app);
    setPickerOpen(false);
    setResult(outcome);
    if (voiceFeedback) speakVoiceReply(outcome.spokenReply, profile.language);
  };

  const handleOpenContactSelector = async () => {
    if (!result?.command || result.command.type !== 'send_message') return;
    const picked = await pickSingleContactFromDevice();
    if (picked.contact) {
      const outcome = launchMessageToContact(picked.contact, result.command.message, result.command.app);
      setPickerOpen(false);
      setResult(outcome);
      if (voiceFeedback) speakVoiceReply(outcome.spokenReply, profile.language);
      return;
    }
    if (picked.permissionRequired && isNativeAndroid) {
      pendingCommandRef.current = lastTranscript;
      requestNativeContactsPermission();
      return;
    }
    setPickerContacts(picked.contacts);
    setContactSearch('');
    setPickerOpen(true);
  };

  const handleSaveContact = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = contactName.trim();
    const cleanPhone = contactPhone.trim();
    if (!cleanName || cleanPhone.replace(/\D/g, '').length < 7) {
      setContactError('Enter a name and a valid phone number (at least 7 digits).');
      return;
    }
    setContactError('');
    addVoiceContact({ name: cleanName, phone: cleanPhone });
    setContactName('');
    setContactPhone('');
  };

  const filteredApps = useMemo(() => {
    const q = appFilter.trim().toLowerCase();
    if (!q) return installedApps.slice(0, 24);
    return installedApps.filter((app) => app.label.toLowerCase().includes(q)).slice(0, 24);
  }, [appFilter, installedApps]);

  const filteredPickerContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return pickerContacts.slice(0, 30);
    return pickerContacts
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q))
      .slice(0, 30);
  }, [contactSearch, pickerContacts]);

  return (
    <div className="page voice-page">
      <PageHeader
        eyebrow="HANDS-FREE ACTIONS"
        title="Voice commands"
        description="Tap the mic and tell Amma to open an app or prepare a WhatsApp message for someone."
        action={
          <Button
            variant="secondary"
            aria-pressed={voiceFeedback}
            onClick={() => toggleVoiceFeedback(!voiceFeedback)}
          >
            {voiceFeedback ? <Volume2 size={16} /> : <VolumeX size={16} />}
            Voice reply {voiceFeedback ? 'on' : 'off'}
          </Button>
        }
      />

      <div className="voice-layout">
        <div className="voice-main">
          <Card className="voice-hero-card">
            <div className="voice-hero-head">
              <div>
                <Badge tone={isNativeAndroid ? 'success' : 'soft'}>
                  {isNativeAndroid ? 'Android app launcher ready' : 'Browser preview mode'}
                </Badge>
                <h2>Speak a command</h2>
              </div>
              <button
                type="button"
                className={`voice-mic-button ${listening ? 'listening' : ''}`}
                aria-pressed={listening}
                onClick={listening ? stopVoice : startVoice}
              >
                {listening ? <MicOff size={26} /> : <Mic size={26} />}
                <span>{listening ? 'Listening… Tap to stop' : 'Tap to speak command'}</span>
              </button>
            </div>

            <form
              className="voice-text-form"
              onSubmit={(event) => {
                event.preventDefault();
                void runCommand(commandText);
              }}
            >
              <label className="sr-only" htmlFor="voice-command-input">
                Type a voice command
              </label>
              <input
                id="voice-command-input"
                className="text-input"
                value={commandText}
                onChange={(event) => setCommandText(event.target.value)}
                placeholder='Type or test a command, e.g. "Open WhatsApp and send hi to Mom"'
              />
              <Button type="submit" disabled={!commandText.trim()}>
                <Send size={16} />
                Run
              </Button>
            </form>

            <div className="voice-samples">
              <small>Try saying or tapping:</small>
              <div className="voice-sample-chips">
                {SAMPLE_COMMANDS.map((sample) => (
                  <button key={sample} type="button" onClick={() => void runCommand(sample)}>
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {result && (
            <Card className="voice-result-card">
              <div className="voice-result-head">
                <div>
                  <span className="eyebrow">COMMAND RESULT</span>
                  {lastTranscript && <h3>&ldquo;{lastTranscript}&rdquo;</h3>}
                </div>
                <Badge
                  tone={
                    result.status === 'executed'
                      ? 'success'
                      : result.status === 'needs_selection' || result.status === 'needs_contacts_permission'
                        ? 'warning'
                        : 'neutral'
                  }
                >
                  {result.command?.type === 'open_app'
                    ? 'Open app'
                    : result.command?.type === 'send_message'
                      ? result.command.app
                      : 'Voice command'}
                </Badge>
              </div>

              {result.command?.type === 'send_message' && (
                <>
                  <div className="voice-parsed-grid">
                    <div>
                      <small>Recipient ({result.command.app})</small>
                      <b>{result.command.recipient}</b>
                    </div>
                    <div>
                      <small>Message</small>
                      <b>{result.command.message || '(Open chat)'}</b>
                    </div>
                  </div>
                  <div className="voice-action-bar">
                    <Button type="button" onClick={() => void handleOpenContactSelector()}>
                      <UserCheck size={16} />
                      Select Contact
                    </Button>
                    {(result.command.app === 'WhatsApp' || result.command.app === 'WhatsApp Business') && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          if (result.command?.type !== 'send_message') return;
                          const outcome = openWhatsAppContactPicker(result.command.message, result.command.app);
                          setPickerOpen(false);
                          setResult(outcome);
                          if (voiceFeedback) speakVoiceReply(outcome.spokenReply, profile.language);
                        }}
                      >
                        <MessageSquareShare size={16} />
                        Choose directly in WhatsApp
                      </Button>
                    )}
                  </div>
                </>
              )}

              {pickerOpen && result.command?.type === 'send_message' && (
                <div className="voice-candidate-list">
                  <small>
                    Select a person to open {result.command.app} with &ldquo;{result.command.message || 'chat'}&rdquo;:
                  </small>
                  <input
                    className="text-input"
                    value={contactSearch}
                    onChange={(event) => setContactSearch(event.target.value)}
                    placeholder="Search contact name or phone number…"
                  />
                  {filteredPickerContacts.length > 0 ? (
                    filteredPickerContacts.map((candidate) => (
                      <button
                        key={`picker-${candidate.name}-${candidate.phone}`}
                        type="button"
                        className="voice-candidate-btn"
                        onClick={() => handlePickCandidate(candidate)}
                      >
                        <span>
                          <b>{candidate.name}</b>
                          <small>{candidate.phone}</small>
                        </span>
                        <MessageSquareShare size={16} />
                      </button>
                    ))
                  ) : (
                    <p className="muted-copy">
                      No saved contacts matched. Add a number below, import a .vcf contacts file, or tap &ldquo;Choose directly in WhatsApp&rdquo;.
                    </p>
                  )}
                </div>
              )}

              <p className="voice-result-detail">
                {result.status === 'executed' && <CheckCircle2 size={16} />}
                <span>{result.detail}</span>
              </p>

              {result.status === 'needs_contacts_permission' && isNativeAndroid && (
                <div className="voice-action-bar">
                  <Button onClick={() => requestNativeContactsPermission()}>
                    <UserCheck size={16} />
                    Allow Android Contacts
                  </Button>
                </div>
              )}

              {result.status === 'needs_selection' && result.candidates && (
                <div className="voice-candidate-list">
                  <small>
                    Choose the exact contact to message on{' '}
                    {result.command?.type === 'send_message' ? result.command.app : 'WhatsApp'}:
                  </small>
                  {result.candidates.map((candidate) => (
                    <button
                      key={`${candidate.name}-${candidate.phone}`}
                      type="button"
                      className="voice-candidate-btn"
                      onClick={() => handlePickCandidate(candidate)}
                    >
                      <span>
                        <b>{candidate.name}</b>
                        <small>{candidate.phone}</small>
                      </span>
                      <MessageSquareShare size={16} />
                    </button>
                  ))}
                </div>
              )}

              {result.status === 'not_found' && result.command?.type === 'send_message' && (
                <form
                  className="voice-text-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!result.command || result.command.type !== 'send_message') return;
                    const cleanedPhone = quickPhone.trim();
                    if (cleanedPhone.replace(/\D/g, '').length < 7) return;
                    addVoiceContact({ name: result.command.recipient, phone: cleanedPhone });
                    const outcome = launchMessageToContact(
                      { name: result.command.recipient, phone: cleanedPhone },
                      result.command.message,
                      result.command.app,
                    );
                    setQuickPhone('');
                    setResult(outcome);
                    if (voiceFeedback) speakVoiceReply(outcome.spokenReply, profile.language);
                  }}
                >
                  <input
                    className="text-input"
                    value={quickPhone}
                    onChange={(event) => setQuickPhone(event.target.value)}
                    placeholder={`Enter phone for ${result.command.recipient} to save & open ${result.command.app}`}
                    maxLength={20}
                  />
                  <Button type="submit" disabled={quickPhone.replace(/\D/g, '').length < 7}>
                    <MessageSquareShare size={16} />
                    Save &amp; Open {result.command.app}
                  </Button>
                </form>
              )}

              {result.openedUrl && (
                <a className="text-link" href={result.openedUrl} target="_blank" rel="noreferrer">
                  Open link again <ExternalLink size={14} />
                </a>
              )}
            </Card>
          )}

          {isNativeAndroid && (
            <Card className="voice-apps-card">
              <SectionTitle
                title="Installed apps on this phone"
                action={<Badge tone="soft">{installedApps.length} apps</Badge>}
              />
              <input
                className="text-input"
                value={appFilter}
                onChange={(event) => setAppFilter(event.target.value)}
                placeholder="Filter installed apps (e.g. WhatsApp, YouTube, Camera)"
              />
              <div className="voice-app-grid">
                {filteredApps.map((app) => (
                  <button
                    key={app.packageName}
                    type="button"
                    className="voice-app-chip"
                    onClick={() => {
                      const launched = openNativeApp(app.label);
                      setLastTranscript(`Open ${app.label}`);
                      setResult({
                        status: launched?.ok ? 'executed' : 'error',
                        command: { type: 'open_app', appName: app.label, raw: `Open ${app.label}` },
                        spokenReply: launched?.ok ? `Opening ${app.label}.` : launched?.error || 'Could not open app.',
                        detail: launched?.ok
                          ? `Launched ${app.label} (${app.packageName}).`
                          : launched?.error || 'Could not launch app.',
                      });
                    }}
                  >
                    <Smartphone size={15} />
                    <span>{app.label}</span>
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="voice-side">
          <Card className="voice-contacts-card">
            <SectionTitle title="Quick contacts" />
            <p className="muted-copy">
              Save names and numbers you say often. In the Android app, you can also match your phone&apos;s Contacts directly.
            </p>

            {isNativeAndroid && (
              <div className="voice-perm-box">
                <div>
                  <b>Phone contacts</b>
                  <small>
                    {contactsGranted ? 'Allowed — voice commands can match your saved contacts.' : 'Optional — allow access to match contacts by name.'}
                  </small>
                </div>
                {!contactsGranted && (
                  <Button variant="secondary" onClick={() => requestNativeContactsPermission()}>
                    Allow
                  </Button>
                )}
              </div>
            )}

            <div className="voice-action-bar">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  void importPhoneContactsToStore().then((res) => setImportStatus(res.message));
                }}
              >
                <UserCheck size={16} />
                Import from phone contacts
              </Button>
              <label className="button secondary" style={{ cursor: 'pointer' }}>
                Import .vcf file
                <input
                  type="file"
                  accept=".vcf,text/vcard,text/x-vcard"
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void file.text().then((text) => {
                      const res = importVcfTextToStore(text);
                      setImportStatus(res.message);
                    });
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
            {importStatus && <p className="inline-status" role="status">{importStatus}</p>}

            <label className="voice-country-field">
              <span>Default country code (for 10-digit numbers)</span>
              <input
                className="text-input"
                value={defaultCountryCode}
                onChange={(event) => setDefaultCountryCode(event.target.value)}
                placeholder="91"
                maxLength={4}
              />
            </label>

            <form className="voice-contact-form" onSubmit={handleSaveContact}>
              <input
                className="text-input"
                value={contactName}
                onChange={(event) => setContactName(event.target.value)}
                placeholder="Contact name (e.g. Mom)"
                maxLength={40}
              />
              <input
                className="text-input"
                value={contactPhone}
                onChange={(event) => setContactPhone(event.target.value)}
                placeholder="Phone (e.g. 9876543210 or +91...)"
                maxLength={20}
              />
              {contactError && <p className="small-warning">{contactError}</p>}
              <Button type="submit" variant="secondary">
                <Plus size={16} />
                Save quick contact
              </Button>
            </form>

            <div className="voice-contact-list">
              {voiceContacts.length === 0 ? (
                <p className="muted-copy">No quick contacts saved yet.</p>
              ) : (
                voiceContacts.map((contact) => (
                  <div key={contact.id} className="voice-contact-row">
                    <div>
                      <b>{contact.name}</b>
                      <small>{contact.phone}</small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${contact.name}`}
                      onClick={() => removeVoiceContact(contact.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="voice-notes-card">
            <SectionTitle title="How it works" />
            <ul className="plain-list">
              <li>
                <b>App launch:</b> In the Android app, saying &ldquo;Open YouTube&rdquo; or &ldquo;Open Instagram&rdquo; opens that app immediately.
              </li>
              <li>
                <b>Person-only messaging:</b> Messages are opened only for the exact person you name (WhatsApp, Messages/SMS, or other installed apps). If more than one contact matches or only a partial name matches, Amma asks you to confirm before opening.
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
