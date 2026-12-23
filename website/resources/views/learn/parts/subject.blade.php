{{-- A subject as a card, with its pillars for a trainee ($done). --}}
<a class="sc {{ $s->colour() }}" href="{{ route('learn.subject', $s->id) }}">
    <span class="cv">@include('learn.parts.pil', ['parts' => isset($done) ? $done[$s->id]->parts : [100, 100, 100, 100, 100]])</span>
    <b>{{ $s->t('name') }}</b><small>{{ collect([isset($done) ? $s->taughtBy() : null, $s->countLessons()])->filter()->join(', ') }}</small>
    @isset($done)<em>{{ __(':n% done', ['n' => App\Support\Local::digits($done[$s->id]->share)]) }}</em>@endisset
</a>
