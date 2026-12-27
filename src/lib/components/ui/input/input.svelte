<script lang="ts">
	import { cn, type WithElementRef } from "$lib/utils.js";
	import type { HTMLInputAttributes, HTMLInputTypeAttribute } from "svelte/elements";

	type InputType = Exclude<HTMLInputTypeAttribute, "file">;

	type Props = WithElementRef<
		Omit<HTMLInputAttributes, "type"> &
			({ type: "file"; files?: FileList | null } | { type?: InputType; files?: undefined })
	>;

	let {
		ref = $bindable(null),
		value = $bindable(),
		type,
		files = $bindable(),
		class: className,
		"data-slot": dataSlot = "input",
		...restProps
	}: Props = $props();
</script>

{#if type === "file"}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"file:border-0 file:bg-transparent file:font-medium h-(--ds-ctl) w-full min-w-0 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:[--ds-field-shadow:inset_0_0_0_1px_var(--mj-danger)]",
			className
		)}
		type="file"
		bind:files
		bind:value
		{...restProps}
	/>
{:else}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"h-(--ds-ctl) w-full min-w-0 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:[--ds-field-shadow:inset_0_0_0_1px_var(--mj-danger)]",
			className
		)}
		{type}
		bind:value
		{...restProps}
	/>
{/if}
