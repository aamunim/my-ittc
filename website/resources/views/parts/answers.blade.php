<div class="answers">
    @foreach ($faqs as $faq)
        <details @if ($loop->first) open @endif>
            <summary>{{ $faq->t('title') }}</summary>
            <div class="prose">{!! App\Support\Html::show($faq->t('body')) !!}</div>
        </details>
    @endforeach
</div>
