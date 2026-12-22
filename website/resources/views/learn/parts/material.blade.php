@php $kd = App\Models\Learn\Material::KINDS[$m->kind]; @endphp
<li><a href="{{ route('learn.material', $m->id) }}">
    <span class="kd {{ $kd[1] }}" aria-hidden="true">{{ $kd[0] }}</span>
    <span class="grow"><b>{{ $m->t('title') }}</b><small>{{ collect([isset($of) ? $m->subject->t('name') : null, __($kd[2]), $m->about()])->filter()->join(', ') }}</small></span>
    @if (! $m->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif
    @if (isset($starred) && $starred->contains($m->id))<x-icon name="star"/><span class="sr">{{ __('Saved') }}</span>@endif
</a></li>
