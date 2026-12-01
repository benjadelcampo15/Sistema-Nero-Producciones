import Link from "next/link";
import { notFound } from "next/navigation";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { eventosParaCarta, obtenerCarta, versionesCarta } from "@/lib/cartas/consultas";
import { SinAcceso } from "../../sin-acceso";
import { EditorCarta } from "./editor";

export default async function PaginaCarta({ params }: PageProps<"/cartas/[id]">) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cartas", "ver")) return <SinAcceso />;
  const { id } = await params;
  const carta = await obtenerCarta(id);
  if (!carta) notFound();
  const [versiones, eventos] = await Promise.all([versionesCarta(id), eventosParaCarta()]);
  return (
    <div className="space-y-3">
      <Link href="/cartas" className="text-sm text-stone-500 hover:text-stone-900">← Cartas / Menús</Link>
      <EditorCarta carta={carta} versiones={versiones} eventos={eventos} editable={puede(usuario, "cartas", "editar")} />
    </div>
  );
}
