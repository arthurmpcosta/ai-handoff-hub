import { createContext, useContext } from 'react';

/** O que cada aba informa ao shell do drawer de configuração (D-077). */
export interface TabApi {
  dirty: boolean;
  saving: boolean;
  /** Salva o rascunho da aba; resolve true só quando o servidor confirmou. Em erro, mantém a edição e resolve false. */
  save: () => Promise<boolean>;
}
export interface ShellApi {
  /** Rodapé do drawer: a aba ativa renderiza ali o seu CTA (um único CTA de salvamento por vez). */
  footer: HTMLElement | null;
  report: (api: TabApi) => void;
}
export const ShellContext = createContext<ShellApi | null>(null);
export const useShell = () => useContext(ShellContext);
