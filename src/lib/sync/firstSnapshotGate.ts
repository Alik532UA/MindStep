/** Скільки чекати на перший знімок. Далі — помилка на екрані, а не нова партія. */
const FIRST_SNAPSHOT_TIMEOUT_MS = 15_000;

/** Обіцянка «перший серверний знімок прийшов», яку закриває або знімок, або збій, або час. */
export class FirstSnapshotGate {
	#resolve = () => {};
	#reject: (reason: unknown) => void = () => {};
	readonly #promise = new Promise<void>((resolve, reject) => {
		this.#resolve = resolve;
		this.#reject = reject;
	});
	readonly #timer = setTimeout(
		() => this.fail(new Error('Timeout: перший знімок партії не прийшов')),
		FIRST_SNAPSHOT_TIMEOUT_MS
	);

	open(): void {
		clearTimeout(this.#timer);
		this.#resolve();
	}

	fail(error: unknown): void {
		clearTimeout(this.#timer);
		this.#reject(error);
	}

	wait(): Promise<void> {
		return this.#promise;
	}
}
