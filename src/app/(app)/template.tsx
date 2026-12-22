// Diferente do layout, o template remonta a cada troca de tela: a classe .pagina
// dá a entrada animada dos blocos de cada página (globals.css).
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="pagina flex-1 flex flex-col min-h-0">{children}</div>;
}
