"use client";

import NextLink from "next/link";
import Image from "next/image";
import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { homePath, isLoginPath, loginPath } from "@/i18n/config";
import { useAuthStore } from "@/lib/store/authStore";
import { rememberPublicLocale } from "@/i18n/localeStore";
import { LocaleSwitch, publicDividerClass, publicIconButtonClass } from "@/components/layout/LocaleSwitch";

interface LandingHeaderProps {
  surface?: "dark" | "light";
  hideLoginAction?: boolean;
}

export function LandingHeader({
  surface = "dark",
  hideLoginAction = false,
}: LandingHeaderProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const t = useTranslations("landingHeader");
  const locale = useLocale();
  const isLight = surface === "light";
  const pathname = usePathname();
  const isLoginPage = isLoginPath(pathname);

  // Prevent scroll when mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isMobileMenuOpen]);

  const toggleMenu = () => setIsMobileMenuOpen(!isMobileMenuOpen);
  const closeMenu = () => setIsMobileMenuOpen(false);

  const navLinks = [
    { name: t("features"), href: isLoginPage ? `${homePath(locale)}#features` : "#features" },
    { name: t("contact"), href: "https://relink.featurebase.app/en", isExternal: true },
  ];
  // 로그인한 회원에게는 로그인 대신 내 링크로 가는 버튼을 보인다
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const entry = isAuthenticated
    ? { label: t("myLinks"), href: "/my-links" }
    : { label: t("login"), href: loginPath(locale) };
  const onEntryClick = () => rememberPublicLocale(locale);

  return (
    <>
      <header className={`fixed w-full top-0 z-sticky flex h-9 md:h-11 items-center justify-between whitespace-nowrap px-5 sm:px-8 lg:px-20 transition-all duration-300 ${
        isLight
          ? "border-b border-slate-200/70 bg-[#F5F3FF]/95 text-slate-800 backdrop-blur-md dark:border-white/10 dark:bg-[#020617]/95 dark:text-white"
          : "border-b border-white/10 bg-black/95 backdrop-blur-md shadow-sm text-white"
      }`}>
        {/* Logo */}
        <NextLink href={homePath(locale)} className="flex items-center space-x-2 group transition-opacity select-none" onClick={closeMenu}>
          <Image src="/relink_logo.png" alt="ReLink" width={24} height={24} className="object-contain group-hover:scale-110 transition-transform" />
          <span className={`text-xl font-bold tracking-tight ${isLight ? 'text-slate-900 dark:text-white' : 'text-white'}`}>ReLink</span>
        </NextLink>

        <div className="flex items-center gap-6">
          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-7 md:flex">
            {navLinks.map((link) => (
              <a 
                key={link.name}
                className={`text-[13px] font-medium transition-colors ${
                  isLight
                    ? 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white' 
                    : 'text-slate-300 hover:text-white'
                }`}
                href={link.href}
                {...(link.isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {link.name}
              </a>
            ))}
            {!hideLoginAction && (
              <NextLink
                href={entry.href}
                onClick={onEntryClick}
                className={`text-[13px] font-medium transition-colors ${
                  isLight
                    ? "text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {entry.label}
              </NextLink>
            )}
          </nav>
          
          <div className="flex items-center gap-2 ml-4">
            {/* 구분선(md 이상) · Language Switch(테마 버튼 바로 왼쪽) */}
            <span aria-hidden="true" className={publicDividerClass(isLight)} />
            <LocaleSwitch variant="public-bar" isLight={isLight} />

            {/* Theme Toggle */}
            <button
              type="button"
              className={publicIconButtonClass(isLight)}
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label={t("toggleTheme")}
            >
              <span
                suppressHydrationWarning
                className="material-symbols-outlined !text-[18px]"
              >
                {resolvedTheme === 'dark' ? 'light_mode' : 'dark_mode'}
              </span>
            </button>

            {/* Mobile Menu Button */}
            <button 
              className={`md:hidden flex items-center p-1.5 md:p-2 rounded-full transition-all active:scale-90 ${
                isLight
                  ? 'text-slate-800 dark:text-white hover:bg-slate-200/50 dark:hover:bg-white/10' 
                  : 'text-white hover:bg-white/10'
              }`}
              onClick={toggleMenu}
              aria-label={t("openMenu")}
            >
              <span className="material-symbols-outlined !text-[20px]">
                {isMobileMenuOpen ? 'close' : 'menu'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Menu Overlay */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeMenu}
              className="fixed inset-0 z-drawer-backdrop bg-black/60 backdrop-blur-sm md:hidden"
            />

            {/* Menu Panel */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 z-drawer w-[250px] bg-[#0a0a0b] border-l border-white/10 shadow-2xl md:hidden flex flex-col"
            >
              <div className="flex flex-col h-full p-5">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center space-x-2">
                    <Image src="/relink_logo.png" alt="ReLink" width={20} height={20} className="object-contain" />
                    <span className="text-base font-bold tracking-tight text-white">ReLink</span>
                  </div>
                  <button 
                    onClick={closeMenu}
                    className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-full transition-colors"
                  >
                    <span className="material-symbols-outlined">close</span>
                  </button>
                </div>

                <nav className="flex flex-col gap-2">
                  {navLinks.map((link) => (
                    <a
                      key={link.name}
                      href={link.href}
                      onClick={closeMenu}
                      className="flex items-center px-3 py-2.5 text-slate-300 hover:text-white hover:bg-white/5 rounded-xl transition-all text-[14px] font-medium group"
                      {...(link.isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    >
                      <span>{link.name}</span>
                      <span className="material-symbols-outlined !text-[18px] ml-auto text-violet-500 opacity-0 -translate-x-2 transition-all group-hover:opacity-100 group-hover:translate-x-0">chevron_right</span>
                    </a>
                  ))}
                  
                  {!hideLoginAction && (
                    <NextLink
                      href={entry.href}
                      onClick={() => {
                        onEntryClick();
                        closeMenu();
                      }}
                      className="mt-4 flex items-center justify-center py-2.5 bg-[linear-gradient(135deg,#6d28d9,#8b5cf6)] text-white rounded-xl text-sm font-bold shadow-lg shadow-violet-600/20 active:scale-[0.98] transition-all"
                    >
                      {entry.label}
                    </NextLink>
                  )}
                </nav>

                <div className="mt-auto pt-5 border-t border-white/5">
                  {/* Language (테마 설정 줄 바로 위) */}
                  <div className="mb-2">
                    <LocaleSwitch variant="public-panel" />
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5 bg-white/5 rounded-2xl">
                    <span className="text-[13px] text-slate-400 font-medium">{t("themeSetting")}</span>
                    <button
                      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                      className="flex h-8 w-15 items-center rounded-full bg-slate-800 p-1 transition-colors relative"
                    >
                      <motion.div 
                        animate={{ x: resolvedTheme === 'dark' ? 28 : 0 }}
                        className="h-6 w-6 rounded-full bg-violet-500 flex items-center justify-center text-white shadow-sm"
                      >
                        <span className="material-symbols-outlined !text-[14px]">
                          {resolvedTheme === 'dark' ? 'dark_mode' : 'light_mode'}
                        </span>
                      </motion.div>
                    </button>
                  </div>
                  
                  <div className="mt-6 text-center">
                    <p className="text-[10px] text-slate-600 font-medium tracking-widest">© 2026 ReLink Inc.</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
