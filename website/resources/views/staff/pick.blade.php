{{-- Which records a section shows: their numbers in the order they are ticked, or none for the newest. $kind, $name, $value. --}}
@php $chosen = array_map(intval(...), array_filter(explode(',', (string) $value))); @endphp
<details class="choose" data-pick>
    <summary data-newest="{{ __('The newest, by itself') }}" data-some="{{ __('{n} chosen') }}">{{ $chosen ? '' : __('The newest, by itself') }}</summary>
    <input type="hidden" name="{{ $name }}" value="{{ $value }}">
    <p class="hint">{{ __('Tick those to be shown, up to 24. They stand in the order you tick them. With none ticked the newest are shown.') }}</p>
    <input type="search" placeholder="{{ __('Search') }}" aria-label="{{ __('Search') }}">
    <ul>@foreach (App\Support\Panel::choosable($kind, $chosen) as $id => [$text, $more])<li><label class="check"><input type="checkbox" data-id="{{ $id }}" @checked(in_array($id, $chosen))> <span>{{ $text }}@if ($more)<small>{{ $more }}</small>@endif</span><em></em></label></li>@endforeach</ul>
</details>
