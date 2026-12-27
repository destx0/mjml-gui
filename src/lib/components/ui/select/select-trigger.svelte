<script lang="ts">
	import { Select as SelectPrimitive } from "bits-ui";
	import Icon from '../../../../ui/kit/Icon.svelte';
	import { cn, type WithoutChild } from "$lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		children,
		size = "default",
		...restProps
	}: WithoutChild<SelectPrimitive.TriggerProps> & {
		size?: "sm" | "default";
	} = $props();
</script>

<SelectPrimitive.Trigger
	bind:ref
	data-slot="select-trigger"
	data-size={size}
	class={cn(
		"flex h-(--ds-ctl) w-fit items-center justify-between gap-1.5 px-2 text-xs whitespace-nowrap select-none data-placeholder:text-fg-3 data-[size=sm]:h-(--ds-ctl-sm) disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:[--ds-btn-shadow:inset_0_0_0_1px_var(--mj-danger)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		className
	)}
	{...restProps}
>
	{@render children?.()}
	<Icon name="chevron" size={14} class="size-3.5 text-fg-3" />
</SelectPrimitive.Trigger>
