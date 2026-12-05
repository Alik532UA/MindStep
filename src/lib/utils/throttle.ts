/**
 * Throttle utility
 * Гарантує, що функція викликається не частіше ніж один раз на вказаний інтервал.
 */
export function throttle<Args extends unknown[]>(fn: (...args: Args) => unknown, limit: number): (...args: Args) => void {
    let inThrottle: boolean;
    return function(this: unknown, ...args: Args) {
        if (!inThrottle) {
            fn.apply(this, args);
            inThrottle = true;
            setTimeout(() => inThrottle = false, limit);
        }
    };
}
