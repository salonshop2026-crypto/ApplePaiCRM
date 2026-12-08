import { useEffect, useState } from 'react';
import { Building2, ExternalLink, MapPin, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  deleteHomepageBranch,
  loadHomepageLocations,
  saveHomepageBranch,
  saveMainShopMapUrl,
  type HomepageSalonBranch,
} from '@/services/homepageLocationsService';

const emptyBranch = (order: number): Omit<HomepageSalonBranch, 'id'> => ({
  branchName: '', managerName: '', address: '', city: '', phoneNumber: '', mapUrl: '', order, isActive: true,
});

export function HomepageLocationsManagement() {
  const [mainMapUrl, setMainMapUrl] = useState('');
  const [branches, setBranches] = useState<HomepageSalonBranch[]>([]);
  const [editing, setEditing] = useState<(Omit<HomepageSalonBranch, 'id'> & { id?: string }) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const refresh = async () => {
    try {
      const data = await loadHomepageLocations(false);
      setMainMapUrl(data.mainShopMapUrl);
      setBranches(data.branches);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load salon locations.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const saveLocation = async () => {
    try {
      setIsSaving(true);
      await saveMainShopMapUrl(mainMapUrl);
      toast.success('Homepage Get Direction location saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save map location.');
    } finally {
      setIsSaving(false);
    }
  };

  const saveBranch = async () => {
    if (!editing?.branchName.trim() || !editing.address.trim()) {
      toast.error('Branch name and address are required.');
      return;
    }
    try {
      setIsSaving(true);
      await saveHomepageBranch(editing);
      setEditing(null);
      await refresh();
      toast.success(editing.id ? 'Salon branch updated.' : 'Salon branch added.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save salon branch.');
    } finally {
      setIsSaving(false);
    }
  };

  const removeBranch = async (branch: HomepageSalonBranch) => {
    if (!window.confirm(`Delete ${branch.branchName} from the public Salons page?`)) return;
    try {
      setIsSaving(true);
      await deleteHomepageBranch(branch.id);
      setBranches(previous => previous.filter(item => item.id !== branch.id));
      toast.success('Salon branch deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to delete salon branch.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><MapPin className="h-4 w-4 text-amber-500" /> Homepage shop map location</CardTitle>
          <p className="text-xs text-muted-foreground">The public homepage “Get Direction” button opens this exact map destination.</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <Label htmlFor="main-shop-map-url">Google Maps location or directions URL</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="main-shop-map-url" type="url" value={mainMapUrl} onChange={event => setMainMapUrl(event.target.value)} placeholder="https://maps.app.goo.gl/..." className="min-w-0 flex-1" />
            <Button onClick={() => void saveLocation()} disabled={isSaving || !mainMapUrl.trim()} className="bg-amber-500 font-bold text-slate-950 hover:bg-amber-600">
              <Save className="mr-1.5 h-4 w-4" /> Save Location
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-foreground">Salon Branches</h2>
          <p className="text-xs text-muted-foreground">Manage branch information and the Get Direction destination shown on the public Salons page.</p>
        </div>
        <Button onClick={() => setEditing(emptyBranch(branches.length))} className="bg-amber-500 font-bold text-slate-950 hover:bg-amber-600">
          <Plus className="mr-1.5 h-4 w-4" /> Add Salon Branch
        </Button>
      </div>

      {editing && (
        <Card className="border-amber-400/70 bg-amber-50/40 dark:bg-amber-950/10">
          <CardHeader className="pb-3"><CardTitle className="text-base">{editing.id ? 'Edit salon branch' : 'Add salon branch'}</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Branch name *</Label><Input value={editing.branchName} onChange={event => setEditing({ ...editing, branchName: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Branch manager</Label><Input value={editing.managerName} onChange={event => setEditing({ ...editing, managerName: event.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>Full address *</Label><Input value={editing.address} onChange={event => setEditing({ ...editing, address: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>City</Label><Input value={editing.city} onChange={event => setEditing({ ...editing, city: event.target.value })} /></div>
            <div className="space-y-1.5"><Label>Phone number</Label><Input value={editing.phoneNumber} onChange={event => setEditing({ ...editing, phoneNumber: event.target.value })} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>Google Maps URL *</Label><Input type="url" value={editing.mapUrl} onChange={event => setEditing({ ...editing, mapUrl: event.target.value })} placeholder="https://maps.app.goo.gl/..." /></div>
            <div className="flex justify-end gap-2 sm:col-span-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={() => void saveBranch()} disabled={isSaving} className="bg-amber-500 font-bold text-slate-950 hover:bg-amber-600"><Save className="mr-1.5 h-4 w-4" /> Save Branch</Button></div>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <div className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">Loading salon branches…</div>
      ) : branches.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center"><Building2 className="mx-auto h-7 w-7 text-amber-500" /><p className="mt-2 text-sm font-bold">No salon branches added yet</p></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {branches.map((branch, index) => (
            <Card key={branch.id} className="overflow-hidden">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">Branch {index + 1} · {branch.isActive ? 'Published' : 'Hidden'}</p>
                    <h3 className="mt-1 truncate font-serif text-lg font-bold">{branch.branchName}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{[branch.address, branch.city].filter(Boolean).join(', ')}</p>
                    {branch.managerName && <p className="mt-2 text-xs"><span className="font-bold">Manager:</span> {branch.managerName}</p>}
                  </div>
                  <MapPin className="h-5 w-5 shrink-0 text-amber-500" />
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
                  <Button variant="outline" size="sm" asChild><a href={branch.mapUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-3.5 w-3.5" /> Preview Map</a></Button>
                  <Button variant="outline" size="sm" onClick={() => setEditing({ ...branch })}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>
                  <Button variant="outline" size="sm" onClick={() => void removeBranch(branch)} className="text-red-600 hover:text-red-700"><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
