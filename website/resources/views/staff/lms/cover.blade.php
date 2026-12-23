{{-- The picture on a subject's card, in its own colour. --}}
<span class="cov {{ $subject->colour() }}"><svg viewBox="0 0 330 118" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
@switch($subject->id % 5)
@case(0)<path d="M150 22h170v84H150z" fill="#ffffff30"/><path d="M166 40h90M166 56h120M166 72h64" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M190 106l-14 30M280 106l14 30" stroke="#ffffff55" stroke-width="6"/>@break
@case(1)<path d="M170 14h110v120H170z" fill="#ffffff30"/><path d="M186 40l8 8 14-16M186 70l8 8 14-16M186 100l8 8 14-16" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M222 42h42M222 72h42M222 102h28" stroke="#ffffff99" stroke-width="5" stroke-linecap="round"/>@break
@case(2)<path d="M150 62l86-40 86 40-86 40z" fill="#ffffff66"/><path d="M186 82v32c30 18 70 18 100 0V82" fill="#ffffff35"/><path d="M318 64v40" stroke="#fff" stroke-width="5"/>@break
@case(3)<path d="M236 38c-24-14-52-18-84-16v84c32-2 60 2 84 16z" fill="#ffffff66"/><path d="M236 38c24-14 52-18 84-16v84c-32-2-60 2-84 16z" fill="#ffffff35"/><path d="M170 46c16 0 32 3 46 9M170 66c16 0 32 3 46 9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>@break
@default<circle cx="236" cy="62" r="72" fill="#ffffff26"/><path d="M236 20a32 32 0 0 0-18 58v12h36V78a32 32 0 0 0-18-58z" fill="#ffffff66"/><path d="M222 100h28M227 111h18" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
@endswitch
</svg>@unless ($subject->is_published)<em class="tag">{{ __('Hidden') }}</em>@endunless</span>
