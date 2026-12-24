X2_df = pd.DataFrame(X2, columns=features)
sns.kdeplot(data=X2_df)
plt.show()