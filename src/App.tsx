/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Virtuoso } from 'react-virtuoso';
import { 
  Search, 
  MoreVertical, 
  Phone, 
  Video, 
  Send, 
  Paperclip, 
  Smile, 
  Bot,
  Check,
  CheckCheck,
  Menu,
  Settings,
  UploadCloud,
  X,
  Mic,
  MicOff,
  VideoOff,
  Maximize2,
  Minimize2,
  ChevronDown
} from 'lucide-react';
import Markdown from 'react-markdown';
import { cn } from './utils';
import { Message, Contact } from './types';
import { generateChatResponse } from './services/gemini';

const INITIAL_CONTACTS: Contact[] = [
  {
    id: 'gemini',
    name: 'Gemini AI',
    avatar: 'https://picsum.photos/seed/gemini/200',
    lastMessage: 'Olá! Como posso ajudar você hoje?',
    lastMessageTime: new Date(),
    isOnline: true,
  },
  {
    id: '1',
    name: 'Alice Silva',
    avatar: 'https://picsum.photos/seed/alice/200',
    lastMessage: 'Você viu o novo design?',
    lastMessageTime: new Date(Date.now() - 3600000),
    isOnline: true,
  },
  {
    id: '2',
    name: 'Bruno Costa',
    avatar: 'https://picsum.photos/seed/bruno/200',
    lastMessage: 'Até amanhã!',
    lastMessageTime: new Date(Date.now() - 7200000),
    isOnline: false,
  },
  {
    id: '3',
    name: 'Carla Souza',
    avatar: 'https://picsum.photos/seed/carla/200',
    lastMessage: 'Obrigada pela ajuda!',
    lastMessageTime: new Date(Date.now() - 86400000),
    isOnline: true,
  }
];

export default function App() {
  const [contacts, setContacts] = useState<Contact[]>(INITIAL_CONTACTS);
  const [activeContactId, setActiveContactId] = useState<string>('gemini');
  const [messages, setMessages] = useState<Record<string, Message[]>>({
    'gemini': [
      { id: '1', text: 'Olá! Eu sou o Gemini, seu assistente inteligente. Como posso ajudar você hoje?', sender: 'ai', timestamp: new Date(), status: 'read' }
    ],
    '1': [{ id: '2', text: 'Oi! Tudo bem?', sender: 'contact', timestamp: new Date(Date.now() - 3600000), status: 'read' }],
    '2': [{ id: '3', text: 'E aí, beleza?', sender: 'contact', timestamp: new Date(Date.now() - 7200000), status: 'read' }],
    '3': [{ id: '4', text: 'Oi, pode me ajudar?', sender: 'contact', timestamp: new Date(Date.now() - 86400000), status: 'read' }],
  });
  const [inputValue, setInputValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isTyping, setIsTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [remoteTyping, setRemoteTyping] = useState<Record<string, boolean>>({});
  const [socket, setSocket] = useState<WebSocket | null>(null);
  const [userId] = useState(() => `user_${Math.floor(Math.random() * 1000)}`);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  
  // Video Call State
  const [callStatus, setCallStatus] = useState<'idle' | 'calling' | 'incoming' | 'active'>('idle');
  const [activeCall, setActiveCall] = useState<{ targetId: string; isCaller: boolean } | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  
  const messagesEndRef = useRef<any>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [userProfile, setUserProfile] = useState({
    name: 'Luis Florêncio',
    email: 'luisflorencio1998@gmail.com',
    avatar: 'https://picsum.photos/seed/me/200'
  });

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const activeContact = contacts.find(c => c.id === activeContactId) || contacts[0];

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}`);
    
    ws.onopen = () => {
      console.log('Connected to WebSocket');
      ws.send(JSON.stringify({ type: 'identify', userId }));
    };

    ws.onmessage = async (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'message') {
        const { contactId, message, senderId } = data;
        // If the message is for me, or I sent it
        setMessages(prev => ({
          ...prev,
          [contactId]: [...(prev[contactId] || []), { ...message, timestamp: new Date(message.timestamp) }]
        }));
        
        // Update last message in contact list
        setContacts(prev => prev.map(c => 
          c.id === contactId ? { ...c, lastMessage: message.text, lastMessageTime: new Date(message.timestamp) } : c
        ));

        // If I'm currently viewing this conversation, send a read receipt
        if (activeContactId === contactId && senderId !== userId) {
          ws.send(JSON.stringify({
            type: 'read_receipt',
            contactId,
            messageId: message.id,
            senderId: userId
          }));
        }
      } else if (data.type === 'history') {
        const { contactId, messages: historyMessages } = data;
        setMessages(prev => ({
          ...prev,
          [contactId]: historyMessages.map((m: any) => ({
            ...m,
            timestamp: new Date(m.timestamp)
          }))
        }));
      } else if (data.type === 'typing') {
        const { contactId, isTyping: isRemoteTyping, senderId } = data;
        if (senderId !== userId) {
          setRemoteTyping(prev => ({
            ...prev,
            [contactId]: isRemoteTyping
          }));
        }
      } else if (data.type === 'read_receipt') {
        const { contactId, messageId, senderId } = data;
        if (senderId !== userId) {
          setMessages(prev => {
            const contactMessages = prev[contactId] || [];
            const updatedMessages = contactMessages.map(m => {
              if (messageId && m.id === messageId) {
                return { ...m, status: 'read' as const };
              } else if (!messageId && m.sender === 'user') {
                return { ...m, status: 'read' as const };
              }
              return m;
            });
            return { ...prev, [contactId]: updatedMessages };
          });
        }
      } else if (data.type === 'delivered_receipt') {
        const { contactId, messageId, senderId } = data;
        if (senderId !== userId) {
          setMessages(prev => {
            const contactMessages = prev[contactId] || [];
            const updatedMessages = contactMessages.map(m => {
              if (m.id === messageId) {
                return { ...m, status: 'delivered' as const };
              }
              return m;
            });
            return { ...prev, [contactId]: updatedMessages };
          });
        }
      } else if (data.type === 'call_request') {
        setCallStatus('incoming');
        setActiveCall({ targetId: data.senderId, isCaller: false });
      } else if (data.type === 'call_response') {
        if (data.accepted) {
          setCallStatus('active');
          startWebRTC(data.senderId, true);
        } else {
          setCallStatus('idle');
          setActiveCall(null);
          alert('Chamada recusada');
        }
      } else if (data.type === 'webrtc_signal') {
        handleWebRTCSignal(data.signal);
      }
    };

    setSocket(ws);

    // Check for API key
    const checkApiKey = async () => {
      if (window.aistudio) {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(hasKey);
      } else {
        setHasApiKey(true); // Fallback for local dev if needed
      }
    };
    checkApiKey();

    return () => {
      ws.close();
    };
  }, []);

  // Request history when active contact changes
  useEffect(() => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({
        type: 'get_history',
        contactId: activeContactId
      }));

      // Mark as read
      socket.send(JSON.stringify({
        type: 'read_receipt',
        contactId: activeContactId,
        senderId: userId
      }));
    }
  }, [activeContactId, socket, userId]);

  // Handle local typing status
  useEffect(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    const timeoutId = setTimeout(() => {
      socket.send(JSON.stringify({
        type: 'typing',
        contactId: activeContactId,
        isTyping: false,
        senderId: userId
      }));
    }, 2000);

    socket.send(JSON.stringify({
      type: 'typing',
      contactId: activeContactId,
      isTyping: inputValue.length > 0,
      senderId: userId
    }));

    return () => clearTimeout(timeoutId);
  }, [inputValue, socket, activeContactId, userId]);

  const scrollToBottom = (behavior: 'auto' | 'smooth' = 'auto') => {
    messagesEndRef.current?.scrollToIndex({
      index: (messages[activeContactId] || []).length - 1,
      align: 'end',
      behavior
    });
  };

  const filteredContacts = contacts.filter(contact => 
    contact.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      scrollToBottom('auto');
    }, 50);
    return () => clearTimeout(timeoutId);
  }, [activeContactId]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputValue.trim() && !selectedImage) return;
    
    // Stop listening if sending message
    if (isListening) {
      setIsListening(false);
    }

    const newMessage: Message = {
      id: Date.now().toString(),
      text: inputValue,
      imageUrl: selectedImage || undefined,
      sender: 'user',
      timestamp: new Date(),
      status: 'sent'
    };

    // Send via WebSocket
    socket?.send(JSON.stringify({
      type: 'message',
      contactId: activeContactId,
      message: newMessage,
      senderId: userId
    }));

    const sentText = inputValue;
    const sentImage = selectedImage;

    setInputValue('');
    setSelectedImage(null);

    // Simulate 'delivered' status after 1 second for non-AI contacts
    if (activeContactId !== 'gemini') {
      setTimeout(() => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({
            type: 'delivered_receipt',
            contactId: activeContactId,
            messageId: newMessage.id,
            senderId: userId
          }));
        }
      }, 1000);

      // Simulate 'read' status after 3 seconds
      setTimeout(() => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({
            type: 'read_receipt',
            contactId: activeContactId,
            messageId: newMessage.id,
            senderId: activeContactId
          }));
        }
      }, 3000);
    }

    // If talking to Gemini, trigger AI response locally
    if (activeContactId === 'gemini') {
      setIsTyping(true);
      // Mark as read immediately for AI
      socket.send(JSON.stringify({
        type: 'read_receipt',
        contactId: 'gemini',
        messageId: newMessage.id,
        senderId: 'gemini'
      }));
      try {
        const aiResponse = await generateChatResponse(sentText, [], sentImage || undefined);
        const aiMessage: Message = {
          id: (Date.now() + 1).toString(),
          text: aiResponse || "Desculpe, não consegui processar sua mensagem.",
          sender: 'ai',
          timestamp: new Date(),
        };
        
        // Send AI response via WebSocket so it's synced
        socket.send(JSON.stringify({
          type: 'message',
          contactId: 'gemini',
          message: aiMessage,
          senderId: 'gemini'
        }));
      } catch (error: any) {
        if (error.message === "QUOTA_EXHAUSTED") {
          setHasApiKey(false);
          alert("Sua cota do Gemini foi atingida. Por favor, selecione uma chave de API paga para continuar.");
        }
      } finally {
        setIsTyping(false);
      }
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setSelectedImage(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const toggleListening = () => {
    if (isListening) {
      setIsListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Seu navegador não suporta reconhecimento de voz.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInputValue(prev => prev + (prev.length > 0 ? ' ' : '') + transcript);
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  // WebRTC Logic
  const startWebRTC = async (targetId: string, isCaller: boolean) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      setLocalStream(stream);
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
      });

      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        setRemoteStream(event.streams[0]);
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = event.streams[0];
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.send(JSON.stringify({
            type: 'webrtc_signal',
            targetId,
            signal: { candidate: event.candidate }
          }));
        }
      };

      if (isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket?.send(JSON.stringify({
          type: 'webrtc_signal',
          targetId,
          signal: { sdp: pc.localDescription }
        }));
      }

      peerConnectionRef.current = pc;
    } catch (err) {
      console.error('WebRTC Error:', err);
      endCall();
    }
  };

  const handleWebRTCSignal = async (signal: any) => {
    const pc = peerConnectionRef.current;
    if (!pc) return;

    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      if (pc.remoteDescription?.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket?.send(JSON.stringify({
          type: 'webrtc_signal',
          targetId: activeCall?.targetId,
          signal: { sdp: pc.localDescription }
        }));
      }
    } else if (signal.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
  };

  const initiateCall = () => {
    if (activeContactId === 'gemini') {
      alert('Gemini ainda não suporta chamadas de vídeo.');
      return;
    }
    setCallStatus('calling');
    setActiveCall({ targetId: activeContactId, isCaller: true });
    socket?.send(JSON.stringify({
      type: 'call_request',
      targetId: activeContactId,
      senderId: userId
    }));
  };

  const acceptCall = () => {
    setCallStatus('active');
    socket?.send(JSON.stringify({
      type: 'call_response',
      targetId: activeCall?.targetId,
      senderId: userId,
      accepted: true
    }));
    startWebRTC(activeCall!.targetId, false);
  };

  const rejectCall = () => {
    socket?.send(JSON.stringify({
      type: 'call_response',
      targetId: activeCall?.targetId,
      senderId: userId,
      accepted: false
    }));
    setCallStatus('idle');
    setActiveCall(null);
  };

  const endCall = () => {
    localStream?.getTracks().forEach(track => track.stop());
    peerConnectionRef.current?.close();
    setCallStatus('idle');
    setActiveCall(null);
    setLocalStream(null);
    setRemoteStream(null);
  };

  const handleOpenKeySelector = async () => {
    if (window.aistudio) {
      await window.aistudio.openSelectKey();
      setHasApiKey(true);
    }
  };

  return (
    <div className="flex h-screen bg-zinc-100 overflow-hidden">
      {/* API Key Selection Overlay */}
      <AnimatePresence>
        {hasApiKey === false && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-zinc-950/80 backdrop-blur-xl p-4"
          >
            <div className="max-w-md w-full bg-white rounded-[2.5rem] p-10 text-center shadow-2xl border border-white/10">
              <div className="w-20 h-20 bg-indigo-600 rounded-3xl flex items-center justify-center text-white mx-auto mb-8 shadow-xl shadow-indigo-200">
                <Bot size={40} />
              </div>
              <h2 className="text-3xl font-black tracking-tight text-zinc-900 mb-4">Configuração Necessária</h2>
              <p className="text-zinc-500 mb-8 font-medium leading-relaxed">
                Para usar as funcionalidades avançadas do Gemini 3.1 Pro, você precisa selecionar uma chave de API paga do Google Cloud.
              </p>
              <div className="space-y-4">
                <button
                  onClick={handleOpenKeySelector}
                  className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-indigo-200 hover:bg-indigo-700 hover:-translate-y-0.5 transition-all active:scale-95"
                >
                  Selecionar Chave de API
                </button>
                <a 
                  href="https://ai.google.dev/gemini-api/docs/billing" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="block text-xs font-bold text-indigo-600 hover:text-indigo-700 uppercase tracking-widest"
                >
                  Saiba mais sobre faturamento
                </a>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <motion.aside 
        initial={false}
        animate={{ 
          width: isSidebarOpen ? 360 : 0, 
          opacity: isSidebarOpen ? 1 : 0,
          x: isSidebarOpen ? 0 : -20
        }}
        className={cn(
          "bg-white border-r border-zinc-200 flex flex-col z-30 absolute md:relative h-full shadow-xl md:shadow-none",
          !isSidebarOpen && "hidden md:flex"
        )}
      >
        <div className="p-6 border-b border-zinc-100 flex items-center justify-between bg-white/50 backdrop-blur-sm sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white shadow-lg shadow-indigo-200">
              <Bot size={20} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">Ferplay</h1>
          </div>
          <button 
            onClick={() => setIsSidebarOpen(false)} 
            className="md:hidden p-2 hover:bg-zinc-100 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 py-4">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 group-focus-within:text-indigo-500 transition-colors" size={18} />
            <input 
              type="text" 
              placeholder="Buscar conversas..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-100 border-transparent border focus:border-indigo-500/30 focus:bg-white rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-indigo-500/5 transition-all"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2">
          {filteredContacts.length > 0 ? (
            filteredContacts.map((contact) => (
              <button
                key={contact.id}
                onClick={() => {
                  setActiveContactId(contact.id);
                  if (window.innerWidth < 768) setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full flex items-center gap-3 p-3 mb-1 rounded-2xl transition-all relative group",
                  activeContactId === contact.id 
                    ? "bg-indigo-50 text-indigo-900" 
                    : "hover:bg-zinc-50 text-zinc-600 hover:text-zinc-900"
                )}
              >
                <div className="relative shrink-0">
                  <img 
                    src={contact.avatar} 
                    alt={contact.name} 
                    className={cn(
                      "w-12 h-12 rounded-2xl object-cover border-2 transition-all",
                      activeContactId === contact.id ? "border-indigo-200 scale-105" : "border-transparent"
                    )}
                    referrerPolicy="no-referrer"
                  />
                  {contact.isOnline && (
                    <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 border-2 border-white rounded-full shadow-sm" />
                  )}
                </div>
                <div className="flex-1 text-left overflow-hidden">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className="font-bold text-sm truncate">{contact.name}</span>
                    <span className="text-[10px] opacity-60 font-medium">
                      {contact.lastMessageTime ? new Date(contact.lastMessageTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  </div>
                  <p className="text-xs opacity-70 truncate leading-relaxed">
                    {contact.id === 'gemini' && <Bot size={12} className="inline mr-1 text-indigo-500" />}
                    {remoteTyping[contact.id] ? (
                      <span className="text-indigo-600 font-semibold italic animate-pulse">Digitando...</span>
                    ) : (
                      contact.lastMessage
                    )}
                  </p>
                </div>
                {activeContactId === contact.id && (
                  <motion.div 
                    layoutId="active-indicator"
                    className="absolute right-2 w-1.5 h-1.5 bg-indigo-600 rounded-full"
                  />
                )}
              </button>
            ))
          ) : (
            <div className="p-8 text-center">
              <p className="text-sm text-zinc-400">Nenhum contato encontrado</p>
            </div>
          )}
        </div>

        <div className="p-4 m-4 rounded-2xl bg-zinc-50 border border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="relative">
              <img 
                src={userProfile.avatar} 
                alt="Meu Perfil" 
                className="w-10 h-10 rounded-xl object-cover border border-zinc-200"
                referrerPolicy="no-referrer"
              />
              <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-emerald-500 border-2 border-zinc-50 rounded-full" />
            </div>
            <div className="flex-1 overflow-hidden">
              <p className="text-sm font-bold text-zinc-900 truncate">{userProfile.name}</p>
              <p className="text-[10px] text-zinc-500 truncate font-medium uppercase tracking-wider">{userProfile.email}</p>
            </div>
            <button 
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 text-zinc-400 hover:text-indigo-600 hover:bg-white rounded-xl transition-all shadow-sm hover:shadow-md"
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </motion.aside>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col bg-white relative">
        {/* Chat Header */}
        <header className="h-20 border-b border-zinc-100 flex items-center justify-between px-6 md:px-8 shrink-0 bg-white/80 backdrop-blur-md sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className={cn(
                "p-2.5 hover:bg-zinc-100 rounded-xl transition-all active:scale-95", 
                isSidebarOpen && "md:hidden"
              )}
            >
              <Menu size={22} className="text-zinc-600" />
            </button>
            <div className="relative group cursor-pointer">
              <img 
                src={activeContact.avatar} 
                alt={activeContact.name} 
                className="w-11 h-11 rounded-2xl object-cover border-2 border-white shadow-sm group-hover:shadow-md transition-all"
                referrerPolicy="no-referrer"
              />
              {activeContact.isOnline && (
                <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 border-white rounded-full shadow-sm" />
              )}
            </div>
            <div>
              <h2 className="font-bold text-zinc-900 leading-tight tracking-tight">{activeContact.name}</h2>
              {remoteTyping[activeContact.id] ? (
                <p className="text-xs text-indigo-600 font-semibold italic animate-pulse">Digitando...</p>
              ) : (
                <div className="flex items-center gap-1.5">
                  <div className={cn("w-1.5 h-1.5 rounded-full", activeContact.isOnline ? "bg-emerald-500" : "bg-zinc-300")} />
                  <p className={cn("text-[11px] font-bold uppercase tracking-wider", activeContact.isOnline ? "text-emerald-600" : "text-zinc-400")}>
                    {activeContact.isOnline ? 'Online' : 'Offline'}
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 md:gap-4">
            <button className="p-2.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 rounded-xl transition-all active:scale-95">
              <Phone size={20} />
            </button>
            <button 
              onClick={initiateCall}
              className="p-2.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 rounded-xl transition-all active:scale-95"
            >
              <Video size={20} />
            </button>
            <div className="w-px h-6 bg-zinc-100 mx-1 hidden md:block" />
            <button className="p-2.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 rounded-xl transition-all active:scale-95">
              <MoreVertical size={20} />
            </button>
          </div>
        </header>

        {/* Messages Container */}
        <div className="flex-1 bg-zinc-50/50 overflow-hidden relative">
          <Virtuoso
            ref={messagesEndRef}
            data={messages[activeContactId] || []}
            firstItemIndex={0}
            initialTopMostItemIndex={(messages[activeContactId] || []).length - 1}
            followOutput="smooth"
            alignToBottom
            atBottomStateChange={(bottom) => setIsAtBottom(bottom)}
            className="h-full"
            itemContent={(_index, msg) => (
              <div className="px-6 md:px-10 py-3">
                <motion.div
                  initial={{ opacity: 0, y: 20, scale: 0.95, transformOrigin: msg.sender === 'user' ? 'bottom right' : 'bottom left' }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", damping: 20, stiffness: 300 }}
                  className={cn(
                    "flex flex-col max-w-[85%] md:max-w-[75%] group",
                    msg.sender === 'user' ? "ml-auto items-end" : "items-start"
                  )}
                >
                  <div className={cn(
                    "px-5 py-3.5 text-[15px] leading-relaxed",
                    msg.sender === 'user' 
                      ? "chat-bubble-user" 
                      : "chat-bubble-contact"
                  )}>
                    {msg.imageUrl && (
                      <img src={msg.imageUrl} alt="Anexo" className="max-w-full rounded-lg mb-2 object-cover" />
                    )}
                    {msg.sender === 'ai' ? (
                      <div className="markdown-body">
                        <Markdown>{msg.text}</Markdown>
                      </div>
                    ) : (
                      msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>
                    )}
                  </div>
                  <div className={cn(
                    "flex items-center gap-2 mt-1.5 px-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300",
                    msg.sender === 'user' ? "flex-row-reverse" : "flex-row"
                  )}>
                    <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-tighter">
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {msg.sender === 'user' && (
                      <div className="flex items-center">
                        {msg.status === 'read' ? (
                          <CheckCheck size={14} className="text-indigo-500 stroke-[3px]" />
                        ) : msg.status === 'delivered' ? (
                          <CheckCheck size={14} className="text-zinc-400 stroke-[2px]" />
                        ) : (
                          <Check size={14} className="text-zinc-400 stroke-[2px]" />
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
            components={{
              Footer: () => (
                <div className="pb-8">
                  {isTyping && activeContactId === 'gemini' && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95, transformOrigin: 'bottom left' }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      className="flex items-start gap-2 px-6 md:px-10 py-2"
                    >
                      <div className="chat-bubble-contact px-5 py-4">
                        <div className="flex gap-1.5">
                          <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                          <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                          <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </div>
              )
            }}
          />

          {/* Scroll to bottom button */}
          <AnimatePresence>
            {!isAtBottom && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.9 }}
                className="absolute bottom-4 right-1/2 translate-x-1/2 z-20"
              >
                <button
                  onClick={() => scrollToBottom('smooth')}
                  className="bg-white text-zinc-600 p-2 rounded-full shadow-lg border border-zinc-200 hover:text-indigo-600 hover:shadow-xl transition-all"
                >
                  <ChevronDown size={20} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Message Input */}
        <footer className="p-6 border-t border-zinc-100 bg-white shadow-[0_-4px_20px_rgba(0,0,0,0.03)] relative">
          {selectedImage && (
            <div className="absolute bottom-full left-0 mb-2 ml-6 p-2 bg-white rounded-xl shadow-lg border border-zinc-100 z-20">
              <div className="relative">
                <img src={selectedImage} alt="Selected" className="h-24 rounded-lg object-cover" />
                <button 
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 hover:bg-red-600 shadow-md"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}
          <form 
            onSubmit={handleSendMessage}
            className="flex items-end gap-3 md:gap-5 max-w-5xl mx-auto"
          >
            <div className="flex items-center gap-1 mb-1">
              <input 
                type="file" 
                accept="image/*" 
                className="hidden" 
                ref={fileInputRef}
                onChange={handleImageSelect}
              />
              <button 
                type="button" 
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all active:scale-90"
              >
                <Paperclip size={22} />
              </button>
              <button type="button" className="p-2.5 text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all active:scale-90">
                <Smile size={22} />
              </button>
            </div>
            
            <div className="flex-1 relative group">
              <textarea 
                rows={1}
                value={inputValue}
                onChange={(e) => {
                  setInputValue(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={isListening ? "Ouvindo seu comando..." : "Escreva uma mensagem..."}
                className={cn(
                  "w-full pl-5 pr-14 py-3.5 bg-zinc-100 border-2 border-transparent focus:border-indigo-500/20 focus:bg-white rounded-2xl text-[15px] focus:outline-none focus:ring-4 focus:ring-indigo-500/5 transition-all resize-none max-h-[120px] overflow-y-auto",
                  isListening && "ring-4 ring-indigo-500/10 border-indigo-500/30"
                )}
              />
              <div className="absolute right-3 bottom-2.5 flex items-center gap-1">
                <button 
                  type="button" 
                  onClick={toggleListening}
                  className={cn(
                    "p-2 rounded-lg transition-all active:scale-90",
                    isListening ? "bg-indigo-600 text-white shadow-lg shadow-indigo-200" : "text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50"
                  )}
                >
                  {isListening ? <MicOff size={20} /> : <Mic size={20} />}
                </button>
              </div>
            </div>

            <button 
              type="submit"
              disabled={!inputValue.trim() && !selectedImage}
              className={cn(
                "p-4 rounded-2xl transition-all active:scale-95 mb-0.5",
                (inputValue.trim() || selectedImage)
                  ? "bg-indigo-600 text-white shadow-xl shadow-indigo-200 hover:bg-indigo-700 hover:-translate-y-0.5" 
                  : "bg-zinc-100 text-zinc-400 cursor-not-allowed"
              )}
            >
              <Send size={22} />
            </button>
          </form>
          <p className="text-[10px] text-center text-zinc-400 mt-3 font-medium uppercase tracking-widest">
            Ferplay Messenger • Powered by Gemini AI
          </p>
        </footer>
      </main>

      {/* Video Call Overlay */}
      <AnimatePresence>
        {callStatus !== 'idle' && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/95 backdrop-blur-xl p-4 md:p-8"
          >
            <div className="relative w-full max-w-5xl aspect-video bg-zinc-900 rounded-[2.5rem] overflow-hidden shadow-[0_0_100px_rgba(0,0,0,0.5)] border border-white/10 group">
              {callStatus === 'active' ? (
                <>
                  <video 
                    ref={remoteVideoRef} 
                    autoPlay 
                    playsInline 
                    className="w-full h-full object-cover"
                  />
                  <motion.div 
                    drag
                    dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
                    className="absolute top-6 right-6 w-1/4 min-w-[160px] aspect-video bg-zinc-800 rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl cursor-move z-10"
                  >
                    <video 
                      ref={localVideoRef} 
                      autoPlay 
                      playsInline 
                      muted 
                      className="w-full h-full object-cover"
                    />
                  </motion.div>
                  
                  {/* Active Call Info */}
                  <div className="absolute top-6 left-6 flex items-center gap-3 bg-black/40 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/10">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                    <span className="text-white text-sm font-bold uppercase tracking-widest">Em Chamada</span>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-white gap-8 bg-gradient-to-b from-zinc-900 to-zinc-950">
                  <div className="relative">
                    <motion.div 
                      animate={{ scale: [1, 1.1, 1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="absolute inset-0 bg-indigo-500/20 rounded-full blur-3xl"
                    />
                    <img 
                      src={activeCall?.isCaller ? activeContact.avatar : contacts.find(c => c.id === activeCall?.targetId)?.avatar} 
                      alt="Avatar" 
                      className="w-40 h-40 rounded-[3rem] border-4 border-white/10 p-1 object-cover relative z-10 shadow-2xl"
                    />
                    <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-indigo-600 px-5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-[0.2em] shadow-xl z-20 border border-indigo-400">
                      {callStatus === 'calling' ? 'Chamando...' : 'Recebendo...'}
                    </div>
                  </div>
                  <div className="text-center relative z-10">
                    <h3 className="text-4xl font-black tracking-tight mb-2">
                      {activeCall?.isCaller ? activeContact.name : contacts.find(c => c.id === activeCall?.targetId)?.name}
                    </h3>
                    <p className="text-zinc-400 font-medium tracking-widest uppercase text-xs">
                      {callStatus === 'calling' ? 'Aguardando resposta' : 'Chamada de vídeo recebida'}
                    </p>
                  </div>
                </div>
              )}

              {/* Call Controls */}
              <motion.div 
                initial={{ y: 100 }}
                animate={{ y: 0 }}
                className="absolute bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-6 px-8 py-5 bg-white/10 backdrop-blur-2xl rounded-[2.5rem] border border-white/10 shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500"
              >
                {callStatus === 'incoming' ? (
                  <>
                    <button 
                      onClick={acceptCall}
                      className="w-16 h-16 bg-emerald-500 text-white rounded-3xl flex items-center justify-center shadow-xl shadow-emerald-500/20 hover:bg-emerald-600 transition-all hover:scale-110 active:scale-95"
                    >
                      <Phone size={32} />
                    </button>
                    <button 
                      onClick={rejectCall}
                      className="w-16 h-16 bg-red-500 text-white rounded-3xl flex items-center justify-center shadow-xl shadow-red-500/20 hover:bg-red-600 transition-all hover:scale-110 active:scale-95"
                    >
                      <Phone size={32} className="rotate-[135deg]" />
                    </button>
                  </>
                ) : (
                  <>
                    <button className="w-14 h-14 bg-white/10 text-white rounded-2xl flex items-center justify-center hover:bg-white/20 transition-all active:scale-90">
                      <Mic size={24} />
                    </button>
                    <button className="w-14 h-14 bg-white/10 text-white rounded-2xl flex items-center justify-center hover:bg-white/20 transition-all active:scale-90">
                      <Video size={24} />
                    </button>
                    <button 
                      onClick={endCall}
                      className="w-20 h-16 bg-red-500 text-white rounded-3xl flex items-center justify-center shadow-xl shadow-red-500/20 hover:bg-red-600 transition-all hover:scale-110 active:scale-95 mx-2"
                    >
                      <VideoOff size={32} />
                    </button>
                    <button className="w-14 h-14 bg-white/10 text-white rounded-2xl flex items-center justify-center hover:bg-white/20 transition-all active:scale-90">
                      <Settings size={24} />
                    </button>
                    <button className="w-14 h-14 bg-white/10 text-white rounded-2xl flex items-center justify-center hover:bg-white/20 transition-all active:scale-90">
                      <Maximize2 size={24} />
                    </button>
                  </>
                )}
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-md p-4"
            onClick={() => setIsSettingsOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="relative w-full max-w-lg bg-white rounded-[2.5rem] shadow-2xl border border-zinc-200 overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="p-8 pb-0 flex items-center justify-between">
                <h2 className="text-2xl font-black tracking-tight text-zinc-900">Perfil</h2>
                <button 
                  onClick={() => setIsSettingsOpen(false)}
                  className="p-2.5 text-zinc-400 hover:bg-zinc-100 rounded-2xl transition-all active:scale-90"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="p-8 pt-6">
                <div className="flex flex-col items-center gap-6 mb-10">
                  <div className="relative group">
                    <img 
                      src={userProfile.avatar}
                      alt="Profile Avatar"
                      className="w-32 h-32 rounded-[2.5rem] object-cover border-4 border-white shadow-2xl"
                    />
                    <label 
                      htmlFor="avatar-upload"
                      className="absolute inset-0 flex items-center justify-center bg-indigo-600/80 rounded-[2.5rem] opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-sm"
                    >
                      <UploadCloud size={32} className="text-white" />
                    </label>
                    <input 
                      id="avatar-upload"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            setUserProfile(prev => ({ ...prev, avatar: event.target?.result as string }));
                          };
                          reader.readAsDataURL(e.target.files[0]);
                        }
                      }}
                    />
                  </div>
                  <div className="text-center">
                    <h3 className="text-xl font-bold text-zinc-900">{userProfile.name}</h3>
                    <p className="text-sm text-zinc-500 font-medium">{userProfile.email}</p>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-zinc-400 ml-1">Nome Completo</label>
                    <input 
                      type="text" 
                      value={userProfile.name}
                      onChange={(e) => setUserProfile(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full px-5 py-4 bg-zinc-100 border-2 border-transparent focus:border-indigo-500/20 focus:bg-white rounded-2xl text-sm font-bold focus:outline-none focus:ring-4 focus:ring-indigo-500/5 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-zinc-400 ml-1">E-mail</label>
                    <input 
                      type="email" 
                      value={userProfile.email}
                      onChange={(e) => setUserProfile(prev => ({ ...prev, email: e.target.value }))}
                      className="w-full px-5 py-4 bg-zinc-100 border-2 border-transparent focus:border-indigo-500/20 focus:bg-white rounded-2xl text-sm font-bold focus:outline-none focus:ring-4 focus:ring-indigo-500/5 transition-all"
                    />
                  </div>
                </div>

                <div className="mt-10 flex gap-3">
                  <button 
                    onClick={() => setIsSettingsOpen(false)}
                    className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-indigo-200 hover:bg-indigo-700 hover:-translate-y-0.5 transition-all active:scale-95"
                  >
                    Salvar Alterações
                  </button>
                  <button 
                    onClick={() => setIsSettingsOpen(false)}
                    className="px-6 py-4 bg-zinc-100 text-zinc-600 rounded-2xl font-bold text-sm hover:bg-zinc-200 transition-all active:scale-95"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
