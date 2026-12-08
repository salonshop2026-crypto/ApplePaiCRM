import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Send,
  Trash2,
  AlertCircle,
  Clock,
  CheckCircle2,
  Loader2,
  Users,
  UserRound,
  Store
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { usePublicNotifications, PublicNotificationItem, type NotificationAudience } from '@/contexts/PublicNotificationsContext';
import { dispatchPushNotification, isPushSupported } from '@/lib/pushNotifications';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export default function PushNotificationsManagement() {
  const navigate = useNavigate();
  const {
    notifications,
    createNotification,
    deleteNotificationGlobal,
  } = usePublicNotifications();

  // Form State - ONLY Title & Message
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audiences, setAudiences] = useState<NotificationAudience[]>(['public']);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Delete Confirmation Dialog State
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();

    if (!trimmedTitle) {
      toast.error('Notification title is required.');
      return;
    }

    if (!trimmedMessage) {
      toast.error('Notification message is required.');
      return;
    }
    if (audiences.length === 0) {
      toast.error('Select at least one audience.');
      return;
    }

    try {
      setIsSubmitting(true);

      // 1. Create in-app public notification (persisted globally to Supabase & local state)
      await createNotification({
        title: trimmedTitle,
        message: trimmedMessage,
        audiences,
      });

      // 2. Dispatch browser push notification if supported
      if (audiences.includes('public') && isPushSupported()) {
        try {
          await dispatchPushNotification({
            title: trimmedTitle,
            body: trimmedMessage,
            url: '/',
          });
        } catch (pushErr) {
          console.warn('Browser push delivery background note:', pushErr);
        }
      }

      toast.success(`Notification sent to ${audiences.map(item => item === 'public' ? 'Public/Customers' : item === 'manager' ? 'Managers' : 'Staff').join(', ')}.`);
      setTitle('');
      setMessage('');
      setAudiences(['public']);
    } catch (err) {
      console.error('Failed to send notification:', err);
      toast.error('Failed to publish notification. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleAudience = (audience: NotificationAudience) => {
    setAudiences(current => current.includes(audience)
      ? current.filter(item => item !== audience)
      : [...current, audience]);
  };

  const audienceOptions: Array<{ value: NotificationAudience; label: string; description: string; icon: React.ElementType }> = [
    { value: 'public', label: 'Public / Customers', description: 'Customer website and app', icon: Store },
    { value: 'manager', label: 'Managers', description: 'Manager dashboard bell', icon: UserRound },
    { value: 'staff', label: 'Staff', description: 'Staff dashboard bell', icon: Users },
  ];

  const handleDelete = async () => {
    if (!deleteConfirmId) return;

    try {
      setIsDeleting(true);
      await deleteNotificationGlobal(deleteConfirmId);
      toast.success('Notification deleted globally.');
      setDeleteConfirmId(null);
    } catch (err) {
      console.error('Failed to delete notification:', err);
      toast.error('Failed to delete notification.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="min-w-0 max-w-4xl mx-auto space-y-6 pb-12">
      <Button
        type="button"
        variant="ghost"
        onClick={() => navigate('/admin/notifications')}
        className="-ml-3 gap-2 text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to notifications
      </Button>
      {/* Page Header */}
      <div className="flex items-center gap-3 border-b border-border/40 pb-5">
        <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
          <Bell className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            Push Notifications
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Send text notifications directly to salon customers and manage sent broadcasts.
          </p>
        </div>
      </div>

      {/* Admin Notification Form (ONLY: Title, Message, Send / Publish button) */}
      <Card className="border-border/70 shadow-xs bg-card">
        <CardHeader className="pb-4 border-b border-border/40">
          <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Send className="h-4 w-4 text-amber-500" />
            Send New Notification
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Choose one or more audiences, then publish the message instantly.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset className="space-y-2" disabled={isSubmitting}>
              <legend className="text-xs font-semibold text-foreground">Send to <span className="text-rose-500">*</span></legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {audienceOptions.map(option => {
                  const selected = audiences.includes(option.value);
                  const Icon = option.icon;
                  return (
                    <label key={option.value} className={cn(
                      'flex min-w-0 cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-amber-500/40',
                      selected ? 'border-amber-500/60 bg-amber-500/10' : 'border-border/70 bg-background hover:bg-muted/40'
                    )}>
                      <input type="checkbox" checked={selected} onChange={() => toggleAudience(option.value)} className="mt-0.5 h-4 w-4 rounded border-border text-amber-500 focus:ring-amber-500" />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-foreground"><Icon className="h-3.5 w-3.5 shrink-0" />{option.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">{option.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {audiences.length === 0 && <p className="text-xs text-rose-600" role="alert">Select at least one audience before publishing.</p>}
            </fieldset>
            {/* 1. Notification Title (Required) */}
            <div className="space-y-1.5">
              <Label htmlFor="notif-title" className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Notification Title <span className="text-rose-500">*</span></span>
                <span className="text-[10px] text-muted-foreground">Required</span>
              </Label>
              <Input
                id="notif-title"
                placeholder="e.g. Festival Hair Care & Spa Special — 20% Off"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="text-sm h-10 bg-background"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* 2. Notification Message (Required) */}
            <div className="space-y-1.5">
              <Label htmlFor="notif-message" className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Notification Message <span className="text-rose-500">*</span></span>
                <span className="text-[10px] text-muted-foreground">Required</span>
              </Label>
              <Textarea
                id="notif-message"
                placeholder="e.g. Enjoy flat 20% savings on all balayage, keratin, and restorative hair spa rituals this week. Walk-ins and online reservations welcome!"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                className="text-sm resize-none bg-background leading-relaxed"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* 3. Send / Publish Button */}
            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                disabled={isSubmitting || !title.trim() || !message.trim() || audiences.length === 0}
                className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-6 shadow-sm shadow-amber-500/20"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Publishing...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" />
                    Send / Publish
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Sent Notifications List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-foreground">Sent Notifications</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
              {notifications.length}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Deleting here removes the notification globally for all users.
          </p>
        </div>

        {notifications.length === 0 ? (
          <Card className="p-8 text-center bg-card/40 border-dashed border-border/80">
            <Bell className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-40" />
            <h3 className="text-sm font-semibold text-foreground">No notifications sent yet</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              Use the form above to enter a title and message, then click Send / Publish.
            </p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((n: PublicNotificationItem) => {
              const formattedDate = new Date(n.createdAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <Card
                  key={n.id}
                  className="bg-card/80 border-border/70 hover:border-amber-500/30 transition-colors shadow-2xs"
                >
                  <CardContent className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" title="Active" />
                        <h3 className="text-sm font-bold text-foreground leading-snug">
                          {n.title}
                        </h3>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {n.message}
                      </p>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {n.audiences.map(audience => <span key={audience} className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">{audience === 'public' ? 'Public / Customers' : audience === 'manager' ? 'Managers' : 'Staff'}</span>)}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground pt-1">
                        <Clock className="h-3 w-3" />
                        <span>Sent: {formattedDate}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end shrink-0 pt-2 sm:pt-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteConfirmId(n.id)}
                        className="text-xs h-8 px-2.5 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 gap-1"
                        title="Delete globally for all users"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Global Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteConfirmId)} onOpenChange={() => setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-rose-500">
              <AlertCircle className="h-4 w-4" />
              Delete Notification Globally?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              This will permanently delete this notification for ALL users across the salon website and notification center.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 mt-3">
            <Button
              variant="outline"
              size="sm"
              disabled={isDeleting}
              onClick={() => setDeleteConfirmId(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={isDeleting}
              onClick={handleDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              {isDeleting ? 'Deleting...' : 'Delete Globally'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
