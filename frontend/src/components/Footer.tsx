import Link from "next/link";
import { Mic2, ShieldCheck } from "lucide-react";

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#09090F] py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#EC4899]">
                <Mic2 className="h-4 w-4 text-white" />
              </span>
              <span className="font-display text-base font-bold">sloperKAraoke</span>
            </div>
            <p className="max-w-md text-sm text-[#A1A1AA] leading-relaxed">
              Умная онлайн-караоке студия с анализом высоты тона (YIN), точности ритма, устойчивости нот и динамики исполнения.
            </p>
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#22C55E]/25 bg-[#22C55E]/10 px-3 py-1.5 text-xs text-[#22C55E]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Запись микрофона включается только с вашего явного разрешения.</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Платформа</h4>
            <ul className="space-y-2 text-sm text-[#A1A1AA]">
              <li><Link href="/catalog" className="hover:text-white transition-colors">Каталог песен</Link></li>
              <li><Link href="/upload" className="hover:text-white transition-colors">Загрузить трек / YouTube</Link></li>
              <li><Link href="/leaderboard" className="hover:text-white transition-colors">Рейтинг исполнителей</Link></li>
              <li><Link href="/profile" className="hover:text-white transition-colors">Личный кабинет</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Технологии</h4>
            <ul className="space-y-2 text-sm text-[#A1A1AA]">
              <li>Web Audio API &amp; YIN F0</li>
              <li>Vocal Analysis Engine (FastAPI)</li>
              <li>YouTube IFrame Player API</li>
              <li>Приватность и удаление данных</li>
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#A1A1AA]">
          <span>© 2026 sloperKAraoke. Все права защищены.</span>
          <span>Создано для объективной оценки вокала и удовольствия от пения.</span>
        </div>
      </div>
    </footer>
  );
}
