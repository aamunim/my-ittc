{{-- The pillars of the logo: one for each chapter ($parts, in percent), filled as far as it is finished. More than eight chapters share them. --}}
<span class="pil" aria-hidden="true">@foreach (! $parts ? [0, 0, 0, 0, 0] : (count($parts) > 8 ? collect($parts)->split(8)->map->avg() : $parts) as $part)<i><b style="height:{{ (int) $part }}%"></b></i>@endforeach</span>
