// Draws the line icon for a symbol, so every screen uses one icon style.
// Data files keep their short symbols; anything not listed is shown as it is.

import {
    BadgeCheck, Bot, Briefcase, Building2, Cake, Calendar, Camera, ChartNoAxesColumn, CircleCheck, CircleHelp, CircleMinus,
    CircleX, Clipboard, CreditCard, Database, Download, Eye, Fingerprint, FileText, Fish, Flame, Gauge, Globe, GraduationCap,
    IdCard, Image, Inbox, Info, Key, KeyRound, Landmark, Lightbulb, Link, Lock, LockOpen, Mail, Map, MapPin, MessageSquare,
    MessageSquareText, Microscope, Monitor, Network, Package, Palette, Paperclip, Pause, Phone, Plug, Plus, Printer, QrCode,
    Radio, Ruler, ScrollText, Search, SearchX, Send, Server, Settings, Shield, ShieldAlert, Skull, Smartphone, Sprout, Square,
    Target, Terminal, ThumbsUp, Timer, TriangleAlert, Trophy, Type, Upload, User, UserX, Users, Volume2, Wrench, X, Check,
    Bug, Wallet, BookOpen, Brain,
} from "lucide-react";

const ICONS = {
    "✓": Check, "✕": X, "✅": CircleCheck, "❌": CircleX, "⚠": TriangleAlert, "🚨": ShieldAlert, "❓": CircleHelp, "ℹ": Info,
    "⚪": CircleMinus, "🔴": CircleX, "🟠": TriangleAlert, "🟡": TriangleAlert, "🟢": CircleCheck, "🔵": Info,
    "🛡": Shield, "📧": Mail, "✉": Mail, "📬": Inbox, "📭": Inbox, "🌐": Globe, "🌍": Globe, "🔍": Search, "🔎": Search,
    "⚡": Gauge, "📱": Smartphone, "🤖": Bot, "📡": Radio, "🛰": Radio, "⚙": Settings, "🔓": LockOpen, "🔒": Lock, "🔐": KeyRound,
    "🔑": Key, "📋": Clipboard, "🎯": Target, "🎭": UserX, "🔗": Link, "📍": MapPin, "🗺": Map, "📄": FileText, "📝": FileText,
    "📘": BookOpen, "📚": BookOpen, "📜": ScrollText, "🔬": Microscope, "👁": Eye, "📥": Download, "📤": Upload, "⏹": Square,
    "⏸": Pause, "⏳": Timer, "💡": Lightbulb, "📸": Camera, "📷": Camera, "🏆": Trophy, "💬": MessageSquareText, "📞": Phone,
    "👤": User, "👥": Users, "📦": Package, "⌨": Terminal, "📊": ChartNoAxesColumn, "🎨": Palette, "🦠": Bug, "🔤": Type,
    "🔌": Plug, "💀": Skull, "☠": Skull, "🗄": Database, "🖥": Monitor, "🪪": IdCard, "📅": Calendar, "🎂": Cake, "📎": Paperclip,
    "🚀": Wrench, "➕": Plus, "🎓": GraduationCap, "📏": Ruler, "🧠": Brain, "🔊": Volume2, "💼": Briefcase, "🔥": Flame,
    "🌱": Sprout, "🎣": Fish, "🔳": QrCode, "👍": ThumbsUp, "🖨": Printer, "💳": CreditCard, "💰": Wallet, "🏢": Building2,
    "🏦": Landmark, "🕵": Fingerprint, "🖼": Image, "🏳": SearchX, "📨": Send, "🧾": BadgeCheck, "🕸": Network, "🗃": Server,
    "🗨": MessageSquare,
};

export default function Glyph({ e, size = "1.15em" }) {
    const Icon = typeof e === "string" ? ICONS[e.replace("\uFE0F", "")] : null;
    if (!Icon) return e ?? null;
    return <Icon size={size} strokeWidth={1.75} aria-hidden="true" style={{ verticalAlign: "-0.2em", flexShrink: 0 }} />;
}
