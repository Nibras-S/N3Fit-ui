import { useQueryClient } from '@tanstack/react-query';
import useGymSocket from '../shared/hooks/useGymSocket';
import { refreshPaymentQueries } from '../features/transactions/lib/paymentCache';

// App-level realtime invalidator. The backend already emits
// `<resource>:<action>` events on every mutation (see emitToGym in
// N3Fit-api/src/shared/socket/socketManager.js); this component translates
// them into queryClient invalidations so every mounted query refetches even
// when the mutation itself went through legacy code that doesn't use
// TanStack Query mutations. That's what lets us migrate features
// incrementally without breaking cache coherence.
//
// Add a new section here when a new feature gets migrated to TanStack Query.
// Must be rendered inside QueryClientProvider and AuthProvider.
// NotificationProvider connects the singleton that useGymSocket subscribes to.
export default function RealtimeSync() {
    const queryClient = useQueryClient();

    // Emitted after the authenticated gym room is joined on every connection.
    // Refetch current state to recover events missed while disconnected.
    useGymSocket(['gym:joined'], () => {
        refreshPaymentQueries(queryClient);
        queryClient.invalidateQueries({ queryKey: ['settings'] });
        queryClient.invalidateQueries({ queryKey: ['expenses', 'list'] });
    });

    useGymSocket(
        ['member:created', 'member:updated', 'member:deleted'],
        () => {
            queryClient.invalidateQueries({ queryKey: ['members'] });
            queryClient.invalidateQueries({ queryKey: ['reminders'] });
        },
    );

    // Reminder cron (whatsappReminder.job.js) fires this after it touches a
    // Reminder doc. Without this, MembersPage's pending-reminder badge stayed
    // stale until some unrelated member mutation accidentally flushed the key.
    useGymSocket(
        ['reminder:updated'],
        () => {
            queryClient.invalidateQueries({ queryKey: ['reminders'] });
        },
    );

    useGymSocket(
        ['transaction:created', 'transaction:updated', 'transaction:deleted'],
        () => {
            refreshPaymentQueries(queryClient);
        },
    );

    useGymSocket(
        ['expense:created', 'expense:updated', 'expense:deleted'],
        () => {
            queryClient.invalidateQueries({ queryKey: ['expenses'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            queryClient.invalidateQueries({ queryKey: ['reports'] });
        },
    );

    // Membership refactor (PR-2): the renewal/registration routes write a
    // Membership row alongside Member + Transaction and emit this event.
    // PR-3 will read from this collection; for now it just keeps the
    // Membership History tab fresh on the member profile.
    useGymSocket(
        ['membership:created', 'membership:updated'],
        () => {
            queryClient.invalidateQueries({ queryKey: ['memberships'] });
            queryClient.invalidateQueries({ queryKey: ['members', 'detail'] });
        },
    );

    // Reset Reports feature: when an admin resets/clears the report baseline,
    // every connected client should refetch their dashboards/reports/expenses
    // so the new floor is reflected immediately. The settings banner reads
    // ['settings'] and flushes too.
    useGymSocket(
        ['settings:baseline-changed'],
        () => {
            queryClient.invalidateQueries({ queryKey: ['settings'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            queryClient.invalidateQueries({ queryKey: ['reports'] });
            queryClient.invalidateQueries({ queryKey: ['expenses'] });
        },
    );

    return null;
}
