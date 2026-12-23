{{-- A letter for a person ($name), or an icon in the colour of a subject ($colourOf). --}}
<span class="face {{ isset($colourOf) ? $colourOf->colour().' sq' : 'c'.($id % 5) }}" aria-hidden="true">@isset($colourOf)<x-icon :name="$icon ?? 'book'"/>@else{{ mb_strtoupper(mb_substr($name, 0, 1)) }}@endisset</span>
